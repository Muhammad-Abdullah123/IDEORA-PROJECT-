import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import multer from 'multer';
import {
  adminApprovalDecisionSchema,
  adminConvertIdeaSchema,
  adminIdeaDecisionSchema,
  adminProvisionSchema,
  adminRoleAssignSchema,
  changePasswordSchema,
  commentCreateSchema,
  evaluationCreateSchema,
  forgotPasswordSchema,
  formatZodError,
  ideaCreateSchema,
  invitationCreateSchema,
  loginSchema,
  memberRegisterSchema,
  milestoneCreateSchema,
  projectLeadRegisterSchema,
  projectUpdateSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  reviewerRegisterSchema,
  taskCreateSchema,
  taskUpdateSchema,
  verifyEmailSchema,
} from '../src/shared/validation';
import type {
  AccountApprovalRecord,
  IdeaSummary,
  InfrastructureStatus,
  ProjectSummary,
  PublicUser,
  Role,
  UploadedFileSummary,
} from '../src/shared/types';
import { ROLE_META } from '../src/shared/types';
import { DATA_DIR, store, type StoredUser } from './db/store';
import {
  decryptField,
  encryptField,
  generateInvitationCode,
  generateSecureToken,
  hashPassword,
  hashToken,
  isFieldEncryptionConfigured,
  maskInvitationCode,
  signDownloadToken,
  verifyDownloadToken,
  verifyPassword,
} from './security/crypto';
import {
  MAX_UPLOAD_BYTES,
  ensureStorageDirectories,
  resolveSafeStoragePath,
  scanBufferForSignatures,
  scanWithClamAvIfConfigured,
} from './security/malware';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from './security/mfa';
import {
  loginRateLimiter,
  passwordResetLimiter,
  resendEmailLimiter,
} from './security/rateLimiter';
import {
  canAccessIdeaForEvaluation,
  canManageProject,
  canViewProject,
  hasPermission,
  type Permission,
} from './security/rbac';
import {
  isSmtpConfigured,
  sendAccountDecisionEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from './services/email';
import { realtimeHub } from './services/events';

const SESSION_COOKIE_NAME = 'ideora_session';
const SHORT_SESSION_MS = 4 * 60 * 60 * 1000; // 4 hours
const REMEMBER_SESSION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const VERIFICATION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const DOWNLOAD_URL_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface AuthenticatedRequest extends Request {
  user?: StoredUser;
  sessionId?: string;
  requestId?: string;
}

const { quarantineDir, storageDir } = ensureStorageDirectories(DATA_DIR);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function emitSessionCookie(res: Response, rawToken: string, maxAgeMs: number): void {
  const maxAgeSeconds = Math.floor(maxAgeMs / 1000);
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
  res.setHeader('Set-Cookie', cookie);
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function sanitizeUser(user: StoredUser): PublicUser {
  const { encryptedPhone: _ignored, ...safeProfile } = user.profile || {};
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    requestedRole: user.requestedRole,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
    mfaEnabled: user.mfaEnabled,
    profile: safeProfile,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function findUserById(id: string | undefined): StoredUser | undefined {
  if (!id) return undefined;
  return store.db.users.find((u) => u.id === id);
}

function serializeFile(fileId: string): UploadedFileSummary | null {
  const f = store.db.uploadedFiles.find((item) => item.id === fileId);
  if (!f) return null;
  const uploader = findUserById(f.uploaderId);
  const token =
    f.scanStatus === 'CLEAN'
      ? signDownloadToken(f.id, Date.now() + DOWNLOAD_URL_TTL_MS)
      : undefined;
  return {
    id: f.id,
    originalName: f.originalName,
    mimeType: f.mimeType,
    sizeBytes: f.sizeBytes,
    sha256: f.sha256,
    scanStatus: f.scanStatus,
    scanEngine: f.scanEngine,
    scanDetails: f.scanDetails,
    uploaderId: f.uploaderId,
    uploaderName: uploader?.fullName,
    createdAt: f.createdAt,
    downloadUrl: token ? `/api/files/${f.id}/download?token=${encodeURIComponent(token)}` : undefined,
  };
}

function serializeIdea(ideaId: string, viewerUserId?: string): IdeaSummary | null {
  const idea = store.db.ideas.find((i) => i.id === ideaId);
  if (!idea) return null;
  const author = findUserById(idea.authorId);
  const decidedBy = findUserById(idea.decidedById);
  const voteCount = store.db.votes.filter((v) => v.ideaId === idea.id).length;
  const userHasVoted = viewerUserId
    ? store.db.votes.some((v) => v.ideaId === idea.id && v.userId === viewerUserId)
    : false;
  const commentCount = store.db.comments.filter((c) => c.ideaId === idea.id).length;
  const evaluationCount = store.db.evaluations.filter((e) => e.ideaId === idea.id).length;
  const assignedReviewers = idea.assignedReviewerIds
    .map((rid) => findUserById(rid))
    .filter((u): u is StoredUser => Boolean(u))
    .map((u) => ({ id: u.id, fullName: u.fullName }));

  const attachments = idea.attachmentIds
    .map((fid) => serializeFile(fid))
    .filter((f): f is UploadedFileSummary => Boolean(f));

  return {
    id: idea.id,
    title: idea.title,
    problem: idea.problem,
    proposedSolution: idea.proposedSolution,
    targetUsers: idea.targetUsers,
    expectedValue: idea.expectedValue,
    category: idea.category,
    authorId: idea.authorId,
    authorName: author?.fullName || 'Former Member',
    authorDepartment: author?.profile.department,
    status: idea.status,
    assignedReviewerIds: idea.assignedReviewerIds,
    assignedReviewers,
    voteCount,
    userHasVoted,
    commentCount,
    evaluationCount,
    decisionReason: idea.decisionReason,
    decidedByName: decidedBy?.fullName,
    decidedAt: idea.decidedAt,
    linkedProjectId: idea.linkedProjectId,
    attachments,
    createdAt: idea.createdAt,
    updatedAt: idea.updatedAt,
  };
}

function serializeProject(projectId: string): ProjectSummary | null {
  const project = store.db.projects.find((p) => p.id === projectId);
  if (!project) return null;
  const lead = findUserById(project.projectLeadId);
  const sourceIdea = store.db.ideas.find((i) => i.id === project.sourceIdeaId);
  const tasks = store.db.tasks.filter((t) => t.projectId === project.id);
  const milestones = store.db.milestones.filter((m) => m.projectId === project.id);
  const completedTaskCount = tasks.filter((t) => t.status === 'DONE').length;
  const completedMilestoneCount = milestones.filter((m) => m.completed).length;

  const totalUnits = tasks.length + milestones.length;
  const completedUnits = completedTaskCount + completedMilestoneCount;
  const completionPercent = totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;

  const teamMembers = project.teamMemberIds
    .map((uid) => findUserById(uid))
    .filter((u): u is StoredUser => Boolean(u))
    .map((u) => ({ id: u.id, fullName: u.fullName, role: u.role }));

  return {
    id: project.id,
    sourceIdeaId: project.sourceIdeaId,
    sourceIdeaTitle: sourceIdea?.title,
    title: project.title,
    description: project.description,
    category: project.category,
    projectLeadId: project.projectLeadId,
    projectLeadName: lead?.fullName || 'Unassigned',
    teamMemberIds: project.teamMemberIds,
    teamMembers,
    status: project.status,
    startDate: project.startDate,
    targetDate: project.targetDate,
    imageUrl: project.imageUrl,
    completionPercent,
    taskCount: tasks.length,
    completedTaskCount,
    milestoneCount: milestones.length,
    completedMilestoneCount,
    deliveryUpdate: project.deliveryUpdate,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function getInfrastructureStatus(): InfrastructureStatus {
  return {
    databaseEngine: process.env.MONGODB_URI?.trim() ? 'mongodb' : 'local-document-store',
    smtpConfigured: isSmtpConfigured(),
    redisConfigured: Boolean(process.env.REDIS_URL?.trim()),
    clamavConfigured: Boolean(process.env.CLAMAV_HOST?.trim()),
    fieldEncryptionConfigured: isFieldEncryptionConfigured(),
    adminProvisioned: store.hasAdminAccount(),
    adminProvisioningTokenRequired: Boolean(process.env.ADMIN_PROVISIONING_TOKEN?.trim()),
    passwordHashingAlgorithm: 'scrypt (N=16384, r=8, p=1, unique 128-bit salt, PHC envelope)',
    sessionPolicy: 'Server-managed HttpOnly, Secure, SameSite=None, Partitioned cookie',
    rateLimitPolicy: '5 failed attempts / 60s rolling window per account + IP',
  };
}

function createSession(user: StoredUser, req: Request, res: Response, rememberMe: boolean): string {
  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const maxAgeMs = rememberMe ? REMEMBER_SESSION_MS : SHORT_SESSION_MS;
  const now = new Date();
  const session = {
    id: store.nextId('ses'),
    userId: user.id,
    tokenHash,
    userAgent: String(req.headers['user-agent'] || 'Unknown client').slice(0, 200),
    ipAddress: getClientIp(req),
    rememberMe,
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + maxAgeMs).toISOString(),
  };
  store.db.sessions.push(session);
  user.lastLoginAt = now.toISOString();
  user.updatedAt = now.toISOString();
  store.save();
  emitSessionCookie(res, rawToken, maxAgeMs);
  return session.id;
}

function resolveSession(req: AuthenticatedRequest): { user: StoredUser; sessionId: string } | null {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') return null;

  const tokenHash = hashToken(rawToken);
  const session = store.db.sessions.find((s) => s.tokenHash === tokenHash && !s.revokedAt);
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    session.revokedAt = new Date().toISOString();
    store.save();
    return null;
  }

  const user = findUserById(session.userId);
  if (!user || user.accountStatus !== 'ACTIVE' || !user.emailVerified) {
    return null;
  }

  session.lastActiveAt = new Date().toISOString();
  return { user, sessionId: session.id };
}

function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) return next();

  // Require custom CSRF header OR same-host Origin on cookie-bearing API mutations
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'IDEORA-Web') return next();

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through to deny
    }
  }

  // Allow direct non-browser calls with no session cookie on auth bootstrap endpoints only
  if (!req.cookies?.[SESSION_COOKIE_NAME]) return next();

  res.status(403).json({
    success: false,
    code: 'CSRF_CHECK_FAILED',
    message: 'Request origin verification failed. Refresh the page and try again.',
  });
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const resolved = resolveSession(req);
  if (!resolved) {
    res.status(401).json({
      success: false,
      code: 'SESSION_EXPIRED',
      message: 'Your session has expired or you are not signed in.',
    });
    return;
  }
  req.user = resolved.user;
  req.sessionId = resolved.sessionId;
  next();
}

function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        code: 'SESSION_EXPIRED',
        message: 'Authentication is required.',
      });
      return;
    }
    if (!hasPermission(req.user.role, permission)) {
      store.appendAudit({
        actorId: req.user.id,
        actorName: req.user.fullName,
        actorRole: req.user.role,
        action: `DENIED_${permission.toUpperCase()}`,
        targetType: 'API',
        targetId: req.path,
        requestId: req.requestId || store.nextId('req'),
        outcome: 'DENIED',
        ipAddress: getClientIp(req),
        metadata: { method: req.method },
      });
      store.appendSecurityEvent({
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        severity: 'HIGH',
        identifier: req.user.email,
        ipAddress: getClientIp(req),
        summary: `${req.user.role} user attempted restricted action "${permission}" on ${req.path}.`,
      });
      res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ACCESS',
        message: 'You do not have permission to perform this action.',
      });
      return;
    }
    next();
  };
}

function validateAndConsumeInvitation(rawCode: string, expectedRole: Role, email: string) {
  const codeHash = hashToken(rawCode.trim());
  const invitation = store.db.invitations.find((inv) => inv.codeHash === codeHash);
  if (!invitation) {
    return { valid: false, message: 'Invitation token was not recognized.' };
  }
  if (invitation.revokedAt) {
    return { valid: false, message: 'This invitation token has been revoked.' };
  }
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
    return { valid: false, message: 'This invitation token has expired.' };
  }
  if (invitation.usedCount >= invitation.maxUses) {
    return { valid: false, message: 'This invitation token has already reached its usage limit.' };
  }
  if (invitation.role !== expectedRole) {
    return { valid: false, message: 'This invitation token is not authorized for the requested role.' };
  }
  if (invitation.invitedEmail && invitation.invitedEmail.toLowerCase() !== email.toLowerCase()) {
    return { valid: false, message: 'This invitation token is bound to a different official email address.' };
  }
  return { valid: true, invitation };
}

async function issueVerificationToken(user: StoredUser, req: Request) {
  // Invalidate prior unused verification tokens for this user
  for (const v of store.db.emailVerifications) {
    if (v.userId === user.id && !v.consumedAt) {
      v.consumedAt = new Date().toISOString();
    }
  }
  const rawToken = generateSecureToken(32);
  store.db.emailVerifications.push({
    id: store.nextId('ver'),
    userId: user.id,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS).toISOString(),
    createdAt: new Date().toISOString(),
  });
  store.save();

  const previewPath = `/auth/verify-email?token=${encodeURIComponent(rawToken)}`;
  const verificationUrl = `${getBaseUrl(req)}${previewPath}`;

  const dispatch = await sendVerificationEmail({
    to: user.email,
    recipientName: user.fullName,
    verificationUrl,
    previewPath,
  });

  return dispatch;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  // Attach request ID
  app.use((req: AuthenticatedRequest, _res, next) => {
    req.requestId = `req_${crypto.randomBytes(4).toString('hex')}`;
    next();
  });

  app.use('/api', csrfGuard);

  // Health & system readiness (public, non-sensitive)
  app.get(['/favicon.ico', '/favicon.svg'], (_req, res) => {
    res.type('image/svg+xml');
    res.send(fs.readFileSync(path.resolve(process.cwd(), 'public/favicon.svg'), 'utf8'));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ideora-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/system/status', (_req, res) => {
    res.json({ success: true, status: getInfrastructureStatus() });
  });

  // Public sanitized showcase for landing page
  app.get('/api/public/showcase', (_req, res) => {
    const publicIdeas = store.db.ideas
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6)
      .map((i) => serializeIdea(i.id))
      .filter((i): i is IdeaSummary => Boolean(i));

    const showcaseProjects = store.db.projects
      .map((p) => serializeProject(p.id))
      .filter((p): p is ProjectSummary => Boolean(p));

    const activeContributors = store.db.users.filter((u) => u.accountStatus === 'ACTIVE').length;
    const launchedCount = store.db.projects.filter((p) => p.status === 'LAUNCHED').length;

    res.json({
      success: true,
      stats: {
        totalIdeas: store.db.ideas.length,
        activeProjects: store.db.projects.filter((p) => p.status === 'IN_PROGRESS').length,
        launchedProducts: launchedCount,
        totalVotes: store.db.votes.length,
        totalEvaluations: store.db.evaluations.length,
        activeContributors,
      },
      ideas: publicIdeas,
      projects: showcaseProjects,
      status: getInfrastructureStatus(),
    });
  });

  // ============================
  // AUTHENTICATED SSE STREAM
  // ============================
  app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const clientId = store.nextId('sse');
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    realtimeHub.addClient({
      id: clientId,
      userId: req.user!.id,
      role: req.user!.role,
      res,
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      realtimeHub.removeClient(clientId);
    });
  });

  // ============================
  // AUTH: ADMIN PROVISIONING (NO PUBLIC SIGNUP)
  // ============================
  app.post('/api/auth/admin/provision', (req: AuthenticatedRequest, res: Response) => {
    const parsed = adminProvisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Please review the highlighted fields.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const { fullName, email, password, organization, provisioningToken } = parsed.data;
    const hasAdmin = store.hasAdminAccount();
    const envToken = process.env.ADMIN_PROVISIONING_TOKEN?.trim();

    let authorizedMethod: 'first_run' | 'env_token' | 'invitation' | null = null;
    let usedInvitationId: string | undefined;

    if (envToken) {
      if (
        provisioningToken &&
        crypto.timingSafeEqual(
          Buffer.from(hashToken(provisioningToken), 'hex'),
          Buffer.from(hashToken(envToken), 'hex')
        )
      ) {
        authorizedMethod = 'env_token';
      }
    }

    if (!authorizedMethod && provisioningToken) {
      const check = validateAndConsumeInvitation(provisioningToken, 'ADMIN', email);
      if (check.valid && check.invitation) {
        authorizedMethod = 'invitation';
        usedInvitationId = check.invitation.id;
      }
    }

    if (!authorizedMethod && !hasAdmin && !envToken) {
      authorizedMethod = 'first_run';
    }

    if (!authorizedMethod) {
      store.appendSecurityEvent({
        eventType: 'ADMIN_PROVISIONING_DENIED',
        severity: 'CRITICAL',
        identifier: email,
        ipAddress: getClientIp(req),
        summary: 'Unauthorized attempt to provision an Administrator account without valid credential.',
      });
      res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ACCESS',
        message: 'Public administrator registration is disabled. Provide a valid provisioning or invitation credential.',
      });
      return;
    }

    if (store.db.users.some((u) => u.email === email)) {
      res.status(409).json({
        success: false,
        code: 'EMAIL_EXISTS',
        message: 'An account with this official email already exists.',
      });
      return;
    }

    if (usedInvitationId) {
      const inv = store.db.invitations.find((i) => i.id === usedInvitationId);
      if (inv) inv.usedCount += 1;
    }

    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: store.nextId('usr'),
      fullName,
      email,
      passwordHash: hashPassword(password),
      role: 'ADMIN',
      requestedRole: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mfaEnabled: false,
      mfaRecoveryCodeHashes: [],
      profile: {
        organization,
        department: 'Platform Governance',
        skills: ['Security Architecture', 'RBAC Governance', 'Audit Oversight'],
      },
      createdAt: now,
      updatedAt: now,
    };

    store.db.users.push(adminUser);
    store.save();

    createSession(adminUser, req, res, false);

    store.appendAudit({
      actorId: adminUser.id,
      actorName: adminUser.fullName,
      actorRole: 'ADMIN',
      action: 'ADMIN_ACCOUNT_PROVISIONED',
      targetType: 'USER',
      targetId: adminUser.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { method: authorizedMethod, organization },
    });

    store.appendSecurityEvent({
      eventType: 'ADMIN_ACCOUNT_PROVISIONED',
      severity: 'MEDIUM',
      identifier: adminUser.email,
      ipAddress: getClientIp(req),
      summary: `Administrator account provisioned via ${authorizedMethod}.`,
    });

    res.status(201).json({
      success: true,
      user: sanitizeUser(adminUser),
      message: 'Administrator account provisioned securely. Enable MFA immediately in Security Center.',
    });
  });

  // ============================
  // AUTH: ROLE-SPECIFIC REGISTRATION
  // ============================
  app.post('/api/auth/register/member', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = memberRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const { fullName, email, password, department, skills, areasOfInterest } = parsed.data;
    if (store.db.users.some((u) => u.email === email)) {
      res.status(409).json({
        success: false,
        code: 'EMAIL_EXISTS',
        message: 'If this email is eligible, a verification instruction will be sent.',
      });
      return;
    }

    const now = new Date().toISOString();
    const user: StoredUser = {
      id: store.nextId('usr'),
      fullName,
      email,
      passwordHash: hashPassword(password),
      role: 'MEMBER', // Never granted privileges by client selection
      requestedRole: 'MEMBER',
      accountStatus: 'PENDING_EMAIL_VERIFICATION',
      emailVerified: false,
      mfaEnabled: false,
      mfaRecoveryCodeHashes: [],
      profile: {
        organization: 'Tech Dastak',
        department,
        skills,
        areasOfInterest,
      },
      createdAt: now,
      updatedAt: now,
    };

    store.db.users.push(user);
    store.save();

    const dispatch = await issueVerificationToken(user, req);

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'PENDING',
      action: 'MEMBER_REGISTRATION_SUBMITTED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { department, emailMode: dispatch.mode },
    });

    res.status(201).json({
      success: true,
      email: user.email,
      accountStatus: user.accountStatus,
      emailDeliveryMode: dispatch.mode,
      emailDelivered: dispatch.delivered,
      previewVerificationPath: dispatch.previewLink,
      message:
        dispatch.mode === 'smtp'
          ? 'Registration received. Verify your official email using the link sent to your inbox.'
          : 'Registration received. SMTP is not configured in this environment — use the preview verification link below to verify email ownership.',
    });
  });

  app.post('/api/auth/register/reviewer', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = reviewerRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const { fullName, email, password, expertise, technicalSkills, evaluationCategories, invitationToken } =
      parsed.data;

    const invCheck = validateAndConsumeInvitation(invitationToken, 'REVIEWER', email);
    if (!invCheck.valid || !invCheck.invitation) {
      store.appendSecurityEvent({
        eventType: 'INVALID_INVITATION_TOKEN',
        severity: 'MEDIUM',
        identifier: email,
        ipAddress: getClientIp(req),
        summary: `Reviewer registration rejected: ${invCheck.message}`,
      });
      res.status(403).json({
        success: false,
        code: 'INVALID_INVITATION',
        message: invCheck.message || 'Valid reviewer invitation token required.',
      });
      return;
    }

    if (store.db.users.some((u) => u.email === email)) {
      res.status(409).json({
        success: false,
        code: 'EMAIL_EXISTS',
        message: 'An account with this official email already exists.',
      });
      return;
    }

    invCheck.invitation.usedCount += 1;
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: store.nextId('usr'),
      fullName,
      email,
      passwordHash: hashPassword(password),
      role: 'MEMBER', // Lowest-privilege baseline until Admin explicitly approves & assigns REVIEWER
      requestedRole: 'REVIEWER',
      accountStatus: 'PENDING_EMAIL_VERIFICATION',
      emailVerified: false,
      mfaEnabled: false,
      mfaRecoveryCodeHashes: [],
      profile: {
        organization: 'Tech Dastak',
        department: 'Enterprise Architecture',
        expertise,
        technicalSkills,
        evaluationCategories,
      },
      createdAt: now,
      updatedAt: now,
    };

    store.db.users.push(user);
    store.db.accountApprovals.push({
      id: store.nextId('apr'),
      userId: user.id,
      requestedRole: 'REVIEWER',
      invitationUsed: true,
      invitationCodeMasked: invCheck.invitation.codeMasked,
      createdAt: now,
    });
    store.save();

    const dispatch = await issueVerificationToken(user, req);

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'PENDING',
      action: 'REVIEWER_REGISTRATION_SUBMITTED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { invitationMasked: invCheck.invitation.codeMasked },
    });

    res.status(201).json({
      success: true,
      email: user.email,
      accountStatus: user.accountStatus,
      emailDeliveryMode: dispatch.mode,
      emailDelivered: dispatch.delivered,
      previewVerificationPath: dispatch.previewLink,
      message:
        'Reviewer request submitted. Verify your email first; an administrator will then approve and assign your Reviewer role.',
    });
  });

  app.post('/api/auth/register/project-lead', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = projectLeadRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const {
      fullName,
      email,
      password,
      department,
      professionalSkills,
      projectExperience,
      invitationToken,
    } = parsed.data;

    const invCheck = validateAndConsumeInvitation(invitationToken, 'PROJECT_LEAD', email);
    if (!invCheck.valid || !invCheck.invitation) {
      store.appendSecurityEvent({
        eventType: 'INVALID_INVITATION_TOKEN',
        severity: 'MEDIUM',
        identifier: email,
        ipAddress: getClientIp(req),
        summary: `Project Lead registration rejected: ${invCheck.message}`,
      });
      res.status(403).json({
        success: false,
        code: 'INVALID_INVITATION',
        message: invCheck.message || 'Valid project lead invitation token required.',
      });
      return;
    }

    if (store.db.users.some((u) => u.email === email)) {
      res.status(409).json({
        success: false,
        code: 'EMAIL_EXISTS',
        message: 'An account with this official email already exists.',
      });
      return;
    }

    invCheck.invitation.usedCount += 1;
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: store.nextId('usr'),
      fullName,
      email,
      passwordHash: hashPassword(password),
      role: 'MEMBER', // Lowest privilege until Admin confirms & assigns PROJECT_LEAD
      requestedRole: 'PROJECT_LEAD',
      accountStatus: 'PENDING_EMAIL_VERIFICATION',
      emailVerified: false,
      mfaEnabled: false,
      mfaRecoveryCodeHashes: [],
      profile: {
        organization: 'Tech Dastak',
        department,
        skills: professionalSkills,
        projectExperience,
      },
      createdAt: now,
      updatedAt: now,
    };

    store.db.users.push(user);
    store.db.accountApprovals.push({
      id: store.nextId('apr'),
      userId: user.id,
      requestedRole: 'PROJECT_LEAD',
      invitationUsed: true,
      invitationCodeMasked: invCheck.invitation.codeMasked,
      createdAt: now,
    });
    store.save();

    const dispatch = await issueVerificationToken(user, req);

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'PENDING',
      action: 'PROJECT_LEAD_REGISTRATION_SUBMITTED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { invitationMasked: invCheck.invitation.codeMasked },
    });

    res.status(201).json({
      success: true,
      email: user.email,
      accountStatus: user.accountStatus,
      emailDeliveryMode: dispatch.mode,
      emailDelivered: dispatch.delivered,
      previewVerificationPath: dispatch.previewLink,
      message:
        'Project Lead request submitted. Verify your email first; an administrator will then approve and assign your role.',
    });
  });

  // ============================
  // AUTH: EMAIL VERIFICATION (STAGE 1)
  // ============================
  app.post('/api/auth/verify-email', (req: AuthenticatedRequest, res: Response) => {
    const parsed = verifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_INVALID',
        message: 'Verification token is malformed or missing.',
      });
      return;
    }

    const tokenHash = hashToken(parsed.data.token);
    const record = store.db.emailVerifications.find((v) => v.tokenHash === tokenHash);

    if (!record) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_INVALID',
        message: 'This verification link is invalid.',
      });
      return;
    }

    if (record.consumedAt) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_EXPIRED',
        message: 'This verification link has already been used.',
      });
      return;
    }

    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_EXPIRED',
        message: 'This verification link has expired. Request a new verification link.',
      });
      return;
    }

    const user = findUserById(record.userId);
    if (!user) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_INVALID',
        message: 'Account associated with this link was not found.',
      });
      return;
    }

    const now = new Date().toISOString();
    record.consumedAt = now;
    user.emailVerified = true;
    user.accountStatus = 'PENDING_ADMIN_APPROVAL';
    user.updatedAt = now;

    // Ensure approval queue record exists
    let approval = store.db.accountApprovals.find((a) => a.userId === user.id && !a.decision);
    if (!approval) {
      approval = {
        id: store.nextId('apr'),
        userId: user.id,
        requestedRole: user.requestedRole,
        invitationUsed: user.requestedRole === 'REVIEWER' || user.requestedRole === 'PROJECT_LEAD',
        createdAt: now,
      };
      store.db.accountApprovals.push(approval);
    }

    // Notify active Admins
    for (const admin of store.db.users.filter((u) => u.role === 'ADMIN' && u.accountStatus === 'ACTIVE')) {
      store.addNotification({
        recipientId: admin.id,
        eventType: 'APPROVAL_QUEUE_NEW',
        title: 'New account awaiting approval',
        message: `${user.fullName} verified their email and requested ${ROLE_META[user.requestedRole].label} access.`,
        actionPath: '/admin/approvals',
      });
    }

    store.save();

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'PENDING',
      action: 'EMAIL_VERIFIED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { nextStatus: 'PENDING_ADMIN_APPROVAL' },
    });

    realtimeHub.emitToRole('ADMIN', 'approval:updated', { userId: user.id });

    res.json({
      success: true,
      email: user.email,
      requestedRole: user.requestedRole,
      accountStatus: user.accountStatus,
      message: 'Email verified successfully. Your request is now in the Administrator Approval Queue.',
    });
  });

  app.post('/api/auth/resend-verification', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = resendVerificationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid official email address.',
      });
      return;
    }

    const ip = getClientIp(req);
    const email = parsed.data.email;
    const rate = resendEmailLimiter.check(email, ip);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many verification resend requests. Please wait before trying again.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }
    resendEmailLimiter.recordFailure(email, ip);

    const user = store.db.users.find((u) => u.email === email);
    let previewVerificationPath: string | undefined;
    if (user && !user.emailVerified && user.accountStatus === 'PENDING_EMAIL_VERIFICATION') {
      const dispatch = await issueVerificationToken(user, req);
      previewVerificationPath = dispatch.previewLink;
    }

    res.json({
      success: true,
      previewVerificationPath,
      message: 'If a pending unverified account matches this email, a fresh verification link has been issued.',
    });
  });

  // ============================
  // AUTH: SIGN-IN WITH 5/60s RATE LIMITER & MFA
  // ============================
  app.post('/api/auth/login', (req: AuthenticatedRequest, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid email address and password.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const { email, password, rememberMe, expectedPortalRole, mfaCode } = parsed.data;
    const ip = getClientIp(req);

    // Strict 5-attempt / 60s rolling-window rate limit check BEFORE password verification
    const limit = loginRateLimiter.check(email, ip);
    if (!limit.allowed) {
      store.appendSecurityEvent({
        eventType: 'RATE_LIMIT_TRIGGERED',
        severity: 'HIGH',
        identifier: email,
        ipAddress: ip,
        summary: `Authentication rate limit enforced (${limit.attemptsUsed} failures in 60s window, bucket=${limit.triggerBucket}).`,
      });
      res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many unsuccessful sign-in attempts. Please try again later.',
        retryAfterSeconds: limit.retryAfterSeconds,
      });
      return;
    }

    const user = store.db.users.find((u) => u.email === email);
    if (!user) {
      loginRateLimiter.recordFailure(email, ip);
      store.appendSecurityEvent({
        eventType: 'FAILED_LOGIN',
        severity: 'LOW',
        identifier: email,
        ipAddress: ip,
        summary: 'Failed sign-in attempt (generic credential rejection).',
      });
      res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email address or password.',
      });
      return;
    }

    const pwResult = verifyPassword(password, user.passwordHash);
    if (!pwResult.valid) {
      const updated = loginRateLimiter.recordFailure(email, ip);
      store.appendSecurityEvent({
        eventType: 'FAILED_LOGIN',
        severity: updated.attemptsUsed >= 4 ? 'MEDIUM' : 'LOW',
        identifier: email,
        ipAddress: ip,
        summary: `Failed sign-in attempt (${updated.attemptsUsed}/5 in rolling window).`,
      });
      if (!updated.allowed) {
        res.status(429).json({
          success: false,
          code: 'AUTH_RATE_LIMITED',
          message: 'Too many unsuccessful sign-in attempts. Please try again later.',
          retryAfterSeconds: updated.retryAfterSeconds,
        });
        return;
      }
      res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email address or password.',
      });
      return;
    }

    // Rehash transparently if security cost parameters were upgraded
    if (pwResult.needsRehash) {
      user.passwordHash = hashPassword(password);
      user.updatedAt = new Date().toISOString();
      store.save();
    }

    // Two-stage trust gate 1: Email ownership verification
    if (!user.emailVerified || user.accountStatus === 'PENDING_EMAIL_VERIFICATION') {
      res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Verify your official email address before signing in.',
      });
      return;
    }

    // Two-stage trust gate 2: Independent Administrator Approval
    if (user.accountStatus === 'PENDING_ADMIN_APPROVAL' || user.accountStatus === 'EMAIL_VERIFIED' || user.accountStatus === 'ADDITIONAL_INFO_REQUIRED') {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_PENDING_APPROVAL',
        message:
          user.accountStatus === 'ADDITIONAL_INFO_REQUIRED'
            ? 'An administrator requested additional information before approving your account.'
            : 'Your email is verified. Access will open once an authorized administrator approves your account.',
      });
      return;
    }

    if (user.accountStatus === 'REJECTED') {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_REJECTED',
        message: 'Your access request was declined by an administrator.',
      });
      return;
    }

    if (user.accountStatus === 'SUSPENDED' || user.accountStatus === 'DISABLED') {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account is currently suspended. Contact Platform Administration.',
      });
      return;
    }

    // Verify MFA when enabled
    if (user.mfaEnabled && user.mfaSecretEncrypted) {
      if (!mfaCode) {
        res.status(200).json({
          success: false,
          code: 'MFA_REQUIRED',
          mfaRequired: true,
          message: 'Enter the 6-digit authenticator code (or a single-use recovery code).',
        });
        return;
      }

      const secret = decryptField(user.mfaSecretEncrypted);
      let mfaValid = verifyTotpCode(secret, mfaCode);

      if (!mfaValid) {
        const normalizedRecovery = mfaCode.trim().toUpperCase();
        const recoveryHash = hashToken(normalizedRecovery);
        const matchIdx = user.mfaRecoveryCodeHashes.indexOf(recoveryHash);
        if (matchIdx !== -1) {
          user.mfaRecoveryCodeHashes.splice(matchIdx, 1);
          store.save();
          mfaValid = true;
        }
      }

      if (!mfaValid) {
        loginRateLimiter.recordFailure(email, ip);
        store.appendSecurityEvent({
          eventType: 'MFA_VERIFICATION_FAILED',
          severity: 'MEDIUM',
          identifier: email,
          ipAddress: ip,
          summary: 'Invalid TOTP or recovery code presented during sign-in.',
        });
        res.status(401).json({
          success: false,
          code: 'MFA_INVALID',
          mfaRequired: true,
          message: 'The authenticator code is invalid or expired.',
        });
        return;
      }
    }

    loginRateLimiter.clearAccount(email);
    createSession(user, req, res, rememberMe);

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'SIGN_IN_SUCCESS',
      targetType: 'SESSION',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: ip,
      metadata: {
        rememberMe,
        portalHint: expectedPortalRole || user.role,
        assignedRole: user.role,
      },
    });

    // Always route based on SERVER-RESOLVED database role, never client selection
    res.json({
      success: true,
      user: sanitizeUser(user),
      redirectPath: ROLE_META[user.role].dashboardPath,
      portalMismatchNotice:
        expectedPortalRole && expectedPortalRole !== user.role
          ? `Signed in with your authorized role (${ROLE_META[user.role].label}).`
          : undefined,
    });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      const tokenHash = hashToken(rawToken);
      const session = store.db.sessions.find((s) => s.tokenHash === tokenHash);
      if (session) {
        session.revokedAt = new Date().toISOString();
        store.save();
      }
    }
    clearSessionCookie(res);
    res.json({ success: true, message: 'Signed out securely.' });
  });

  app.post('/api/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const now = new Date().toISOString();
    let count = 0;
    for (const s of store.db.sessions) {
      if (s.userId === req.user!.id && !s.revokedAt) {
        s.revokedAt = now;
        count += 1;
      }
    }
    store.save();
    clearSessionCookie(res);

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'LOGOUT_ALL_DEVICES',
      targetType: 'SESSION',
      targetId: req.user!.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { revokedSessions: count },
    });

    res.json({ success: true, revokedCount: count, message: 'All active sessions revoked.' });
  });

  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    const resolved = resolveSession(req);
    if (!resolved) {
      res.json({ success: true, authenticated: false, user: null });
      return;
    }
    res.json({ success: true, authenticated: true, user: sanitizeUser(resolved.user) });
  });

  app.get('/api/auth/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const list = store.db.sessions
      .filter((s) => s.userId === req.user!.id && !s.revokedAt && new Date(s.expiresAt).getTime() > Date.now())
      .map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress,
        rememberMe: s.rememberMe,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        expiresAt: s.expiresAt,
        isCurrent: s.id === req.sessionId,
      }));
    res.json({ success: true, sessions: list });
  });

  app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = store.db.sessions.find((s) => s.id === req.params.id && s.userId === req.user!.id);
    if (!session) {
      res.status(404).json({ success: false, message: 'Session not found.' });
      return;
    }
    session.revokedAt = new Date().toISOString();
    store.save();
    if (session.id === req.sessionId) clearSessionCookie(res);
    res.json({ success: true, message: 'Session revoked.' });
  });

  // ============================
  // AUTH: PASSWORD RECOVERY & CHANGE
  // ============================
  app.post('/api/auth/forgot-password', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Enter a valid email address.' });
      return;
    }

    const email = parsed.data.email;
    const ip = getClientIp(req);
    const rate = passwordResetLimiter.check(email, ip);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many reset requests. Please try again shortly.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }
    passwordResetLimiter.recordFailure(email, ip);

    const user = store.db.users.find((u) => u.email === email && u.accountStatus === 'ACTIVE');
    let previewResetPath: string | undefined;
    if (user) {
      const rawToken = generateSecureToken(32);
      store.db.passwordResets.push({
        id: store.nextId('rst'),
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS).toISOString(),
        createdAt: new Date().toISOString(),
      });
      store.save();

      const previewPath = `/auth/reset-password?token=${encodeURIComponent(rawToken)}`;
      const dispatch = await sendPasswordResetEmail({
        to: user.email,
        recipientName: user.fullName,
        resetUrl: `${getBaseUrl(req)}${previewPath}`,
        previewPath,
      });
      previewResetPath = dispatch.previewLink;

      store.appendSecurityEvent({
        eventType: 'PASSWORD_RESET_REQUESTED',
        severity: 'LOW',
        identifier: email,
        ipAddress: ip,
        summary: 'Password reset link issued (single-use, 15m TTL).',
      });
    }

    res.json({
      success: true,
      previewResetPath,
      message: 'If an active account matches this email, a single-use password reset link has been sent.',
    });
  });

  app.post('/api/auth/reset-password', (req: AuthenticatedRequest, res: Response) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Check your password requirements and reset link.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const tokenHash = hashToken(parsed.data.token);
    const reset = store.db.passwordResets.find((r) => r.tokenHash === tokenHash);
    if (!reset || reset.consumedAt || new Date(reset.expiresAt).getTime() <= Date.now()) {
      res.status(400).json({
        success: false,
        code: 'VERIFICATION_LINK_EXPIRED',
        message: 'This password reset link is invalid, already used, or expired.',
      });
      return;
    }

    const user = findUserById(reset.userId);
    if (!user) {
      res.status(400).json({ success: false, message: 'Account not found.' });
      return;
    }

    const now = new Date().toISOString();
    reset.consumedAt = now;
    user.passwordHash = hashPassword(parsed.data.password);
    user.updatedAt = now;

    // Revoke ALL active sessions following password reset
    for (const s of store.db.sessions) {
      if (s.userId === user.id && !s.revokedAt) {
        s.revokedAt = now;
      }
    }
    store.save();

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { sessionsRevoked: true },
    });

    res.json({
      success: true,
      message: 'Password updated and all prior sessions revoked. Sign in with your new passphrase.',
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Review password requirements.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const user = req.user!;
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash).valid) {
      res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
      return;
    }

    const now = new Date().toISOString();
    user.passwordHash = hashPassword(parsed.data.newPassword);
    user.updatedAt = now;

    // Revoke other sessions
    for (const s of store.db.sessions) {
      if (s.userId === user.id && s.id !== req.sessionId && !s.revokedAt) {
        s.revokedAt = now;
      }
    }
    store.save();

    res.json({ success: true, message: 'Password changed and other active sessions revoked.' });
  });

  // ============================
  // AUTH: TOTP MFA (RFC 6238)
  // ============================
  app.post('/api/auth/mfa/enroll', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const secret = generateTotpSecret();
    user.mfaPendingSecretEncrypted = encryptField(secret);
    user.updatedAt = new Date().toISOString();
    store.save();

    res.json({
      success: true,
      secretBase32: secret,
      otpAuthUri: buildOtpAuthUri(user.email, secret),
      message: 'Add this key to your authenticator app, then confirm a 6-digit code to activate MFA.',
    });
  });

  app.post('/api/auth/mfa/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const code = String(req.body?.code || '').trim();
    const user = req.user!;
    if (!user.mfaPendingSecretEncrypted) {
      res.status(400).json({ success: false, message: 'Start MFA enrollment first.' });
      return;
    }
    const secret = decryptField(user.mfaPendingSecretEncrypted);
    if (!verifyTotpCode(secret, code)) {
      res.status(400).json({ success: false, message: 'Invalid 6-digit authenticator code.' });
      return;
    }

    const recoveryCodes = generateRecoveryCodes(8);
    user.mfaEnabled = true;
    user.mfaSecretEncrypted = user.mfaPendingSecretEncrypted;
    user.mfaPendingSecretEncrypted = undefined;
    user.mfaRecoveryCodeHashes = recoveryCodes.map((c) => hashToken(c.toUpperCase()));
    user.updatedAt = new Date().toISOString();
    store.save();

    store.appendAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'MFA_ENABLED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { recoveryCodesIssued: recoveryCodes.length },
    });

    res.json({
      success: true,
      recoveryCodes,
      message: 'MFA enabled. Store these single-use recovery codes securely — they will not be shown again.',
    });
  });

  app.post('/api/auth/mfa/disable', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const password = String(req.body?.password || '');
    const user = req.user!;
    if (!verifyPassword(password, user.passwordHash).valid) {
      res.status(401).json({ success: false, message: 'Password confirmation failed.' });
      return;
    }
    user.mfaEnabled = false;
    user.mfaSecretEncrypted = undefined;
    user.mfaPendingSecretEncrypted = undefined;
    user.mfaRecoveryCodeHashes = [];
    user.updatedAt = new Date().toISOString();
    store.save();

    store.appendSecurityEvent({
      eventType: 'MFA_DISABLED',
      severity: user.role === 'ADMIN' ? 'HIGH' : 'MEDIUM',
      identifier: user.email,
      ipAddress: getClientIp(req),
      summary: `MFA disabled for ${user.role} account.`,
    });

    res.json({ success: true, message: 'MFA has been disabled.' });
  });

  // ============================
  // SECURE FILE UPLOAD QUARANTINE PIPELINE
  // ============================
  app.post(
    '/api/files/upload',
    requireAuth,
    requirePermission('files:upload'),
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({
            success: false,
            code: 'UPLOAD_REJECTED',
            message: err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 5 MB limit.' : 'Invalid file upload.',
          });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'Select a file to upload.' });
        return;
      }

      const fileId = store.nextId('fil');
      const safeOriginal = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      const ext = path.extname(safeOriginal).toLowerCase();
      const storageKey = `${crypto.randomUUID()}${ext}`;

      // Stage 1: Write to isolated non-public quarantine directory
      const quarantinePath = resolveSafeStoragePath(quarantineDir, storageKey);
      fs.writeFileSync(quarantinePath, file.buffer);

      // Stage 2: Signature, MIME, extension, executable & EICAR heuristic scan
      const localScan = scanBufferForSignatures(file.buffer, safeOriginal, file.mimetype);
      let finalClean = localScan.allowed;
      let scanEngine = localScan.scanEngine;
      let scanDetails = localScan.details;

      // Stage 3: Optional ClamAV daemon scan
      if (finalClean) {
        const clam = await scanWithClamAvIfConfigured(file.buffer);
        if (clam.checked || !clam.clean) {
          finalClean = clam.clean;
          scanEngine = clam.checked ? 'clamav-instream+signature-guard' : scanEngine;
          scanDetails = clam.details;
        }
      }

      if (!finalClean) {
        // Purge quarantined file immediately
        try {
          fs.unlinkSync(quarantinePath);
        } catch {
          // ignore
        }

        const rejectedRecord = {
          id: fileId,
          originalName: safeOriginal,
          storageKey: '',
          mimeType: file.mimetype,
          sizeBytes: file.size,
          sha256: localScan.sha256,
          scanStatus: 'REJECTED' as const,
          scanEngine,
          scanDetails,
          uploaderId: req.user!.id,
          createdAt: new Date().toISOString(),
        };
        store.db.uploadedFiles.unshift(rejectedRecord);
        store.save();

        store.appendSecurityEvent({
          eventType: 'MALWARE_OR_INVALID_UPLOAD_BLOCKED',
          severity: 'HIGH',
          identifier: req.user!.email,
          ipAddress: getClientIp(req),
          summary: `Blocked upload "${safeOriginal}": ${scanDetails}`,
        });

        res.status(400).json({
          success: false,
          code: 'UPLOAD_QUARANTINED_REJECTED',
          message: `Upload blocked by malware scanner: ${scanDetails}`,
          file: serializeFile(fileId),
        });
        return;
      }

      // Stage 4: Promote clean file from quarantine to controlled non-public storage
      const cleanPath = resolveSafeStoragePath(storageDir, storageKey);
      fs.renameSync(quarantinePath, cleanPath);

      const cleanRecord = {
        id: fileId,
        originalName: safeOriginal,
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        sha256: localScan.sha256,
        scanStatus: 'CLEAN' as const,
        scanEngine,
        scanDetails,
        uploaderId: req.user!.id,
        createdAt: new Date().toISOString(),
      };
      store.db.uploadedFiles.unshift(cleanRecord);
      store.save();

      store.appendAudit({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'FILE_UPLOAD_SCANNED_CLEAN',
        targetType: 'FILE',
        targetId: fileId,
        requestId: req.requestId || store.nextId('req'),
        outcome: 'SUCCESS',
        ipAddress: getClientIp(req),
        metadata: { fileName: safeOriginal, sizeBytes: file.size },
      });

      res.status(201).json({
        success: true,
        file: serializeFile(fileId),
        message: 'File passed quarantine inspection and was released to controlled storage.',
      });
    }
  );

  app.get('/api/files/:id/download', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const token = String(req.query.token || '');
    if (!verifyDownloadToken(req.params.id, token)) {
      res.status(403).json({
        success: false,
        code: 'SIGNED_URL_EXPIRED',
        message: 'Signed download URL is invalid or expired.',
      });
      return;
    }

    const record = store.db.uploadedFiles.find((f) => f.id === req.params.id && f.scanStatus === 'CLEAN');
    if (!record || !record.storageKey) {
      res.status(404).json({ success: false, message: 'File not found.' });
      return;
    }

    const filePath = resolveSafeStoragePath(storageDir, record.storageKey);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Stored file unavailable.' });
      return;
    }

    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${record.originalName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  });

  // ============================
  // IDEAS, VOTES & COMMENTS
  // ============================
  app.get('/api/ideas', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();
    const sort = String(req.query.sort || 'newest');
    const mine = req.query.mine === 'true';

    let items = store.db.ideas
      .map((i) => serializeIdea(i.id, req.user!.id))
      .filter((i): i is IdeaSummary => Boolean(i));

    if (mine) {
      items = items.filter((i) => i.authorId === req.user!.id);
    }
    if (category && category !== 'ALL') {
      items = items.filter((i) => i.category === category);
    }
    if (status && status !== 'ALL') {
      items = items.filter((i) => i.status === status);
    }
    if (search) {
      items = items.filter(
        (i) =>
          i.title.toLowerCase().includes(search) ||
          i.problem.toLowerCase().includes(search) ||
          i.authorName.toLowerCase().includes(search)
      );
    }

    if (sort === 'votes') {
      items.sort((a, b) => b.voteCount - a.voteCount);
    } else if (sort === 'comments') {
      items.sort((a, b) => b.commentCount - a.commentCount);
    } else {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    res.json({ success: true, ideas: items });
  });

  app.get('/api/ideas/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const idea = serializeIdea(req.params.id, req.user!.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }

    const comments = store.db.comments
      .filter((c) => c.ideaId === idea.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    // Evaluations visible to Admin or assigned Reviewer only
    const evaluations =
      req.user!.role === 'ADMIN' || canAccessIdeaForEvaluation(req.user!, idea)
        ? store.db.evaluations
            .filter((e) => e.ideaId === idea.id)
            .map((e) => ({
              ...e,
              reviewerName: findUserById(e.reviewerId)?.fullName || 'Reviewer',
            }))
        : [];

    res.json({ success: true, idea, comments, evaluations });
  });

  app.post('/api/ideas', requireAuth, requirePermission('ideas:create'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = ideaCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Review the idea submission fields.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    // Only accept clean uploaded files owned by this user
    const validAttachmentIds = parsed.data.attachmentIds.filter((fid) =>
      store.db.uploadedFiles.some(
        (f) => f.id === fid && f.uploaderId === req.user!.id && f.scanStatus === 'CLEAN'
      )
    );

    const now = new Date().toISOString();
    const idea = {
      id: store.nextId('idea'),
      title: parsed.data.title,
      problem: parsed.data.problem,
      proposedSolution: parsed.data.proposedSolution,
      targetUsers: parsed.data.targetUsers,
      expectedValue: parsed.data.expectedValue,
      category: parsed.data.category,
      authorId: req.user!.id,
      attachmentIds: validAttachmentIds,
      status: 'SUBMITTED' as const,
      assignedReviewerIds: [],
      createdAt: now,
      updatedAt: now,
    };

    store.db.ideas.unshift(idea);
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'IDEA_SUBMITTED',
      targetType: 'IDEA',
      targetId: idea.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { category: idea.category },
    });

    realtimeHub.emitToAll('idea:updated', { ideaId: idea.id });

    res.status(201).json({
      success: true,
      idea: serializeIdea(idea.id, req.user!.id),
      message: 'Idea submitted successfully. Votes never auto-approve ideas; governance review is required.',
    });
  });

  app.post('/api/ideas/:id/vote', requireAuth, requirePermission('ideas:vote'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }

    // Enforce unique compound (userId, ideaId) index
    const exists = store.db.votes.some((v) => v.ideaId === idea.id && v.userId === req.user!.id);
    if (!exists) {
      store.db.votes.push({
        id: store.nextId('vt'),
        userId: req.user!.id,
        ideaId: idea.id,
        createdAt: new Date().toISOString(),
      });
      store.save();
    }

    const voteCount = store.db.votes.filter((v) => v.ideaId === idea.id).length;
    realtimeHub.emitToAll('idea:updated', { ideaId: idea.id, voteCount });

    res.json({ success: true, voteCount, userHasVoted: true });
  });

  app.delete('/api/ideas/:id/vote', requireAuth, requirePermission('ideas:vote'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }
    store.db.votes = store.db.votes.filter((v) => !(v.ideaId === idea.id && v.userId === req.user!.id));
    store.save();

    const voteCount = store.db.votes.filter((v) => v.ideaId === idea.id).length;
    realtimeHub.emitToAll('idea:updated', { ideaId: idea.id, voteCount });

    res.json({ success: true, voteCount, userHasVoted: false });
  });

  app.post('/api/ideas/:id/comments', requireAuth, requirePermission('ideas:comment'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }
    const parsed = commentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Comment validation failed.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const now = new Date().toISOString();
    const comment = {
      id: store.nextId('cmt'),
      ideaId: idea.id,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      parentCommentId: parsed.data.parentCommentId || null,
      content: parsed.data.content,
      createdAt: now,
      updatedAt: now,
    };

    store.db.comments.push(comment);
    store.save();

    if (idea.authorId !== req.user!.id) {
      store.addNotification({
        recipientId: idea.authorId,
        eventType: 'IDEA_COMMENT',
        title: 'New comment on your idea',
        message: `${req.user!.fullName} commented on "${idea.title}".`,
        actionPath: '/member/ideas',
      });
    }

    realtimeHub.emitToAll('idea:updated', { ideaId: idea.id });

    res.status(201).json({ success: true, comment });
  });

  app.delete('/api/comments/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const idx = store.db.comments.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ success: false, message: 'Comment not found.' });
      return;
    }
    const comment = store.db.comments[idx];
    if (comment.authorId !== req.user!.id && req.user!.role !== 'ADMIN') {
      res.status(403).json({ success: false, message: 'You can only delete your own comments.' });
      return;
    }
    store.db.comments.splice(idx, 1);
    store.save();
    res.json({ success: true });
  });

  // ============================
  // REVIEWER WORKSPACE (STRICT ASSIGNMENT CHECK)
  // ============================
  app.get('/api/reviewer/assigned-ideas', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user!.role !== 'REVIEWER' && req.user!.role !== 'ADMIN') {
      res.status(403).json({ success: false, code: 'UNAUTHORIZED_ACCESS', message: 'Reviewer role required.' });
      return;
    }

    const assigned = store.db.ideas
      .filter((idea) => req.user!.role === 'ADMIN' || idea.assignedReviewerIds.includes(req.user!.id))
      .map((i) => serializeIdea(i.id, req.user!.id))
      .filter((i): i is IdeaSummary => Boolean(i));

    res.json({ success: true, ideas: assigned });
  });

  app.get('/api/reviewer/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user!.role !== 'REVIEWER' && req.user!.role !== 'ADMIN') {
      res.status(403).json({ success: false, code: 'UNAUTHORIZED_ACCESS', message: 'Reviewer role required.' });
      return;
    }

    const list = store.db.evaluations
      .filter((e) => req.user!.role === 'ADMIN' || e.reviewerId === req.user!.id)
      .map((e) => ({
        ...e,
        ideaTitle: store.db.ideas.find((i) => i.id === e.ideaId)?.title || 'Idea',
        reviewerName: findUserById(e.reviewerId)?.fullName || 'Reviewer',
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    res.json({ success: true, evaluations: list });
  });

  app.post('/api/reviewer/ideas/:id/evaluations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }

    // Layer 3: Strict ownership / assignment verification
    if (!canAccessIdeaForEvaluation(req.user!, idea)) {
      store.appendSecurityEvent({
        eventType: 'IDOR_EVALUATION_BLOCKED',
        severity: 'HIGH',
        identifier: req.user!.email,
        ipAddress: getClientIp(req),
        summary: `Blocked attempt to evaluate unassigned idea ${idea.id}.`,
      });
      res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ACCESS',
        message: 'Reviewers can only evaluate ideas explicitly assigned to them.',
      });
      return;
    }

    const parsed = evaluationCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Review evaluation scoring and notes.',
        fieldErrors: formatZodError(parsed.error),
      });
      return;
    }

    const now = new Date().toISOString();
    let evaluation = store.db.evaluations.find(
      (e) => e.ideaId === idea.id && e.reviewerId === req.user!.id
    );

    if (evaluation) {
      Object.assign(evaluation, parsed.data, { updatedAt: now });
    } else {
      evaluation = {
        id: store.nextId('eval'),
        ideaId: idea.id,
        reviewerId: req.user!.id,
        ...parsed.data,
        createdAt: now,
        updatedAt: now,
      };
      store.db.evaluations.unshift(evaluation);
    }

    if (idea.status === 'SUBMITTED') {
      idea.status = 'UNDER_REVIEW';
      idea.updatedAt = now;
    }
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'EVALUATION_SUBMITTED',
      targetType: 'IDEA',
      targetId: idea.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { recommendation: parsed.data.recommendation },
    });

    realtimeHub.emitToRole('ADMIN', 'idea:updated', { ideaId: idea.id });

    res.status(201).json({
      success: true,
      evaluation: {
        ...evaluation,
        ideaTitle: idea.title,
        reviewerName: req.user!.fullName,
      },
      message: 'Evaluation submitted. Final approval remains reserved for Administrators.',
    });
  });

  // ============================
  // PROJECT LEAD & PROJECTS (STRICT ASSIGNMENT CHECK)
  // ============================
  app.get('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const projects = store.db.projects
      .filter((p) => canViewProject(req.user!, p))
      .map((p) => serializeProject(p.id))
      .filter((p): p is ProjectSummary => Boolean(p));

    res.json({ success: true, projects });
  });

  app.get('/api/lead/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user!.role !== 'PROJECT_LEAD' && req.user!.role !== 'ADMIN') {
      res.status(403).json({ success: false, code: 'UNAUTHORIZED_ACCESS', message: 'Project Lead role required.' });
      return;
    }

    const projects = store.db.projects
      .filter((p) => req.user!.role === 'ADMIN' || p.projectLeadId === req.user!.id)
      .map((p) => serializeProject(p.id))
      .filter((p): p is ProjectSummary => Boolean(p));

    const projectIds = new Set(projects.map((p) => p.id));
    const tasks = store.db.tasks
      .filter((t) => projectIds.has(t.projectId))
      .map((t) => ({ ...t, ownerName: findUserById(t.ownerId)?.fullName || 'Unassigned' }));
    const milestones = store.db.milestones.filter((m) => projectIds.has(m.projectId));

    const assignableUsers = store.db.users
      .filter((u) => u.accountStatus === 'ACTIVE')
      .map((u) => ({ id: u.id, fullName: u.fullName, role: u.role }));

    res.json({ success: true, projects, tasks, milestones, assignableUsers });
  });

  app.get('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const raw = store.db.projects.find((p) => p.id === req.params.id);
    if (!raw) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!canViewProject(req.user!, raw)) {
      res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ACCESS',
        message: 'You are not authorized to view this project.',
      });
      return;
    }
    const tasks = store.db.tasks
      .filter((t) => t.projectId === raw.id)
      .map((t) => ({ ...t, ownerName: findUserById(t.ownerId)?.fullName || 'Unassigned' }));
    const milestones = store.db.milestones.filter((m) => m.projectId === raw.id);

    res.json({ success: true, project: serializeProject(raw.id), tasks, milestones });
  });

  app.patch('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const project = store.db.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!canManageProject(req.user!, project)) {
      store.appendSecurityEvent({
        eventType: 'IDOR_PROJECT_BLOCKED',
        severity: 'HIGH',
        identifier: req.user!.email,
        ipAddress: getClientIp(req),
        summary: `Blocked unauthorized modification attempt on project ${project.id}.`,
      });
      res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ACCESS',
        message: 'Only the assigned Project Lead or an Administrator can update this project.',
      });
      return;
    }

    const parsed = projectUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    if (parsed.data.status) project.status = parsed.data.status;
    if (parsed.data.deliveryUpdate !== undefined) project.deliveryUpdate = parsed.data.deliveryUpdate;
    if (parsed.data.teamMemberIds) project.teamMemberIds = [...new Set(parsed.data.teamMemberIds)];
    project.updatedAt = new Date().toISOString();
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'PROJECT_UPDATED',
      targetType: 'PROJECT',
      targetId: project.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { status: project.status },
    });

    realtimeHub.emitToAll('project:updated', { projectId: project.id });

    res.json({ success: true, project: serializeProject(project.id) });
  });

  app.post('/api/projects/:id/tasks', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const project = store.db.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!canManageProject(req.user!, project)) {
      res.status(403).json({ success: false, message: 'Not authorized to manage tasks for this project.' });
      return;
    }

    const parsed = taskCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const now = new Date().toISOString();
    const task = {
      id: store.nextId('tsk'),
      projectId: project.id,
      ...parsed.data,
      status: 'TODO' as const,
      createdAt: now,
      updatedAt: now,
    };
    store.db.tasks.unshift(task);
    store.save();

    res.status(201).json({
      success: true,
      task: { ...task, ownerName: findUserById(task.ownerId)?.fullName || 'Unassigned' },
    });
  });

  app.patch('/api/tasks/:taskId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const task = store.db.tasks.find((t) => t.id === req.params.taskId);
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found.' });
      return;
    }
    const project = store.db.projects.find((p) => p.id === task.projectId);
    if (!project || (!canManageProject(req.user!, project) && task.ownerId !== req.user!.id)) {
      res.status(403).json({ success: false, message: 'Not authorized to update this task.' });
      return;
    }

    const parsed = taskUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    Object.assign(task, parsed.data, { updatedAt: new Date().toISOString() });
    store.save();

    res.json({
      success: true,
      task: { ...task, ownerName: findUserById(task.ownerId)?.fullName || 'Unassigned' },
      project: serializeProject(project.id),
    });
  });

  app.post('/api/projects/:id/milestones', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const project = store.db.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!canManageProject(req.user!, project)) {
      res.status(403).json({ success: false, message: 'Not authorized to add milestones to this project.' });
      return;
    }

    const parsed = milestoneCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const milestone = {
      id: store.nextId('ms'),
      projectId: project.id,
      title: parsed.data.title,
      targetDate: parsed.data.targetDate,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    store.db.milestones.push(milestone);
    store.save();

    res.status(201).json({ success: true, milestone, project: serializeProject(project.id) });
  });

  app.patch('/api/milestones/:milestoneId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const milestone = store.db.milestones.find((m) => m.id === req.params.milestoneId);
    if (!milestone) {
      res.status(404).json({ success: false, message: 'Milestone not found.' });
      return;
    }
    const project = store.db.projects.find((p) => p.id === milestone.projectId);
    if (!project || !canManageProject(req.user!, project)) {
      res.status(403).json({ success: false, message: 'Not authorized to update this milestone.' });
      return;
    }

    const completed = Boolean(req.body?.completed);
    milestone.completed = completed;
    milestone.completedAt = completed ? new Date().toISOString() : undefined;
    store.save();

    res.json({ success: true, milestone, project: serializeProject(project.id) });
  });

  // ============================
  // NOTIFICATIONS
  // ============================
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const list = store.db.notifications
      .filter((n) => n.recipientId === req.user!.id)
      .slice(0, 50);
    res.json({ success: true, notifications: list });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const n = store.db.notifications.find((x) => x.id === req.params.id && x.recipientId === req.user!.id);
    if (n) {
      n.read = true;
      store.save();
    }
    res.json({ success: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    for (const n of store.db.notifications) {
      if (n.recipientId === req.user!.id) n.read = true;
    }
    store.save();
    res.json({ success: true });
  });

  // ============================
  // ADMIN GOVERNANCE & SECURITY CENTER
  // ============================
  app.get('/api/admin/overview', requireAuth, requirePermission('platform:manage'), (_req, res) => {
    const users = store.db.users;
    const approvalsPending = store.db.users.filter(
      (u) => u.accountStatus === 'PENDING_ADMIN_APPROVAL' || u.accountStatus === 'EMAIL_VERIFIED'
    ).length;

    const roleCounts: Record<Role, number> = {
      ADMIN: users.filter((u) => u.role === 'ADMIN').length,
      MEMBER: users.filter((u) => u.role === 'MEMBER').length,
      REVIEWER: users.filter((u) => u.role === 'REVIEWER').length,
      PROJECT_LEAD: users.filter((u) => u.role === 'PROJECT_LEAD').length,
    };

    const statusCounts = {
      SUBMITTED: store.db.ideas.filter((i) => i.status === 'SUBMITTED').length,
      UNDER_REVIEW: store.db.ideas.filter((i) => i.status === 'UNDER_REVIEW').length,
      APPROVED: store.db.ideas.filter((i) => i.status === 'APPROVED').length,
      CONVERTED: store.db.ideas.filter((i) => i.status === 'CONVERTED_TO_PROJECT').length,
      REJECTED: store.db.ideas.filter((i) => i.status === 'REJECTED').length,
    };

    res.json({
      success: true,
      kpis: {
        totalUsers: users.length,
        verifiedAccounts: users.filter((u) => u.emailVerified).length,
        pendingApprovals: approvalsPending,
        activeProjects: store.db.projects.filter((p) => p.status === 'IN_PROGRESS').length,
        pendingIdeaDecisions: store.db.ideas.filter(
          (i) => i.status === 'SUBMITTED' || i.status === 'UNDER_REVIEW'
        ).length,
        securityAlerts: store.db.securityEvents.filter(
          (e) => e.severity === 'HIGH' || e.severity === 'CRITICAL'
        ).length,
        cleanUploads: store.db.uploadedFiles.filter((f) => f.scanStatus === 'CLEAN').length,
        blockedUploads: store.db.uploadedFiles.filter((f) => f.scanStatus === 'REJECTED').length,
      },
      roleBreakdown: Object.entries(roleCounts).map(([role, count]) => ({
        role: ROLE_META[role as Role].shortLabel,
        count,
        color: ROLE_META[role as Role].accent,
      })),
      ideaPipeline: [
        { stage: 'Submitted', count: statusCounts.SUBMITTED },
        { stage: 'In Review', count: statusCounts.UNDER_REVIEW },
        { stage: 'Approved', count: statusCounts.APPROVED },
        { stage: 'In Projects', count: statusCounts.CONVERTED },
        { stage: 'Rejected', count: statusCounts.REJECTED },
      ],
      status: getInfrastructureStatus(),
      recentAuditLogs: store.db.auditLogs.slice(0, 12),
      recentSecurityEvents: store.db.securityEvents.slice(0, 12),
      activeSseClients: realtimeHub.activeCount(),
    });
  });

  app.get('/api/admin/approvals', requireAuth, requirePermission('users:approve'), (_req, res) => {
    const records: AccountApprovalRecord[] = [];
    for (const a of store.db.accountApprovals) {
      const applicant = findUserById(a.userId);
      if (!applicant) continue;
      const reviewer = findUserById(a.reviewedBy);
      records.push({
        id: a.id,
        userId: applicant.id,
        applicantName: applicant.fullName,
        applicantEmail: applicant.email,
        requestedRole: a.requestedRole,
        assignedRole: a.assignedRole,
        emailVerified: applicant.emailVerified,
        accountStatus: applicant.accountStatus,
        invitationUsed: a.invitationUsed,
        invitationCodeMasked: a.invitationCodeMasked,
        department: applicant.profile.department,
        skills: applicant.profile.skills || applicant.profile.technicalSkills,
        expertise: applicant.profile.expertise,
        projectExperience: applicant.profile.projectExperience,
        reviewedBy: a.reviewedBy,
        reviewedByName: reviewer?.fullName,
        decision: a.decision,
        reason: a.reason,
        reviewedAt: a.reviewedAt,
        createdAt: a.createdAt,
      });
    }
    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ success: true, approvals: records });
  });

  app.post('/api/admin/approvals/:id/approve', requireAuth, requirePermission('users:approve'), async (req: AuthenticatedRequest, res: Response) => {
    const approval = store.db.accountApprovals.find((a) => a.id === req.params.id);
    if (!approval) {
      res.status(404).json({ success: false, message: 'Approval record not found.' });
      return;
    }

    const applicant = findUserById(approval.userId);
    if (!applicant) {
      res.status(404).json({ success: false, message: 'Applicant user not found.' });
      return;
    }

    // Security invariant: never allow self-approval
    if (applicant.id === req.user!.id) {
      res.status(403).json({
        success: false,
        code: 'SELF_APPROVAL_BLOCKED',
        message: 'Administrators cannot approve their own account.',
      });
      return;
    }

    // Security invariant: email must be verified BEFORE activation
    if (!applicant.emailVerified) {
      res.status(400).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Applicant must complete email ownership verification before account activation.',
      });
      return;
    }

    const parsed = adminApprovalDecisionSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const assignedRole = parsed.data.assignedRole || approval.requestedRole;
    const now = new Date().toISOString();

    applicant.role = assignedRole;
    applicant.accountStatus = 'ACTIVE';
    applicant.updatedAt = now;

    approval.assignedRole = assignedRole;
    approval.decision = 'APPROVED';
    approval.reviewedBy = req.user!.id;
    approval.reason = parsed.data.reason || 'Verified and approved by administrator.';
    approval.reviewedAt = now;

    store.save();

    await sendAccountDecisionEmail({
      to: applicant.email,
      recipientName: applicant.fullName,
      decision: 'APPROVED',
      assignedRole: ROLE_META[assignedRole].label,
      signInUrl: `${getBaseUrl(req)}${ROLE_META[assignedRole].signInPath}`,
    });

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'ACCOUNT_APPROVED',
      targetType: 'USER',
      targetId: applicant.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { requestedRole: approval.requestedRole, assignedRole },
    });

    realtimeHub.emitToRole('ADMIN', 'approval:updated', { approvalId: approval.id });

    res.json({
      success: true,
      message: `${applicant.fullName} approved and activated as ${ROLE_META[assignedRole].label}.`,
    });
  });

  app.post('/api/admin/approvals/:id/reject', requireAuth, requirePermission('users:approve'), async (req: AuthenticatedRequest, res: Response) => {
    const approval = store.db.accountApprovals.find((a) => a.id === req.params.id);
    if (!approval) {
      res.status(404).json({ success: false, message: 'Approval record not found.' });
      return;
    }
    const applicant = findUserById(approval.userId);
    if (!applicant) {
      res.status(404).json({ success: false, message: 'Applicant not found.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim() || 'Request did not meet internal access criteria.';
    const now = new Date().toISOString();

    applicant.accountStatus = 'REJECTED';
    applicant.updatedAt = now;
    approval.decision = 'REJECTED';
    approval.reviewedBy = req.user!.id;
    approval.reason = reason;
    approval.reviewedAt = now;
    store.save();

    await sendAccountDecisionEmail({
      to: applicant.email,
      recipientName: applicant.fullName,
      decision: 'REJECTED',
      reason,
    });

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'ACCOUNT_REJECTED',
      targetType: 'USER',
      targetId: applicant.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { reason },
    });

    res.json({ success: true, message: `Request for ${applicant.fullName} rejected.` });
  });

  app.post('/api/admin/approvals/:id/request-information', requireAuth, requirePermission('users:approve'), async (req: AuthenticatedRequest, res: Response) => {
    const approval = store.db.accountApprovals.find((a) => a.id === req.params.id);
    if (!approval) {
      res.status(404).json({ success: false, message: 'Approval record not found.' });
      return;
    }
    const applicant = findUserById(approval.userId);
    if (!applicant) {
      res.status(404).json({ success: false, message: 'Applicant not found.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim() || 'Please provide additional department verification.';
    const now = new Date().toISOString();

    applicant.accountStatus = 'ADDITIONAL_INFO_REQUIRED';
    applicant.updatedAt = now;
    approval.decision = 'INFO_REQUESTED';
    approval.reviewedBy = req.user!.id;
    approval.reason = reason;
    approval.reviewedAt = now;
    store.save();

    await sendAccountDecisionEmail({
      to: applicant.email,
      recipientName: applicant.fullName,
      decision: 'INFO_REQUESTED',
      reason,
    });

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'ACCOUNT_INFO_REQUESTED',
      targetType: 'USER',
      targetId: applicant.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { reason },
    });

    res.json({ success: true, message: 'Additional information request logged and sent.' });
  });

  app.get('/api/admin/users', requireAuth, requirePermission('platform:manage'), (_req, res) => {
    res.json({
      success: true,
      users: store.db.users.map((u) => sanitizeUser(u)),
    });
  });

  app.post('/api/admin/users/:id/suspend', requireAuth, requirePermission('users:suspend'), (req: AuthenticatedRequest, res: Response) => {
    const user = findUserById(req.params.id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }
    if (user.id === req.user!.id) {
      res.status(400).json({ success: false, message: 'You cannot suspend your own administrator account.' });
      return;
    }
    const now = new Date().toISOString();
    user.accountStatus = 'SUSPENDED';
    user.updatedAt = now;
    for (const s of store.db.sessions) {
      if (s.userId === user.id && !s.revokedAt) s.revokedAt = now;
    }
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'USER_SUSPENDED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { sessionsRevoked: true },
    });

    res.json({ success: true, user: sanitizeUser(user) });
  });

  app.post('/api/admin/users/:id/activate', requireAuth, requirePermission('users:suspend'), (req: AuthenticatedRequest, res: Response) => {
    const user = findUserById(req.params.id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(400).json({ success: false, message: 'Cannot activate an account with unverified email.' });
      return;
    }
    user.accountStatus = 'ACTIVE';
    user.updatedAt = new Date().toISOString();
    store.save();
    res.json({ success: true, user: sanitizeUser(user) });
  });

  app.post('/api/admin/users/:id/assign-role', requireAuth, requirePermission('users:assign_role'), (req: AuthenticatedRequest, res: Response) => {
    const user = findUserById(req.params.id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }
    if (user.id === req.user!.id) {
      res.status(403).json({ success: false, message: 'Administrators cannot modify their own role.' });
      return;
    }
    const parsed = adminRoleAssignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const previousRole = user.role;
    user.role = parsed.data.role;
    user.updatedAt = new Date().toISOString();
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'ROLE_CHANGED',
      targetType: 'USER',
      targetId: user.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { previousRole, nextRole: user.role, reason: parsed.data.reason },
    });

    res.json({ success: true, user: sanitizeUser(user) });
  });

  // Invitations
  app.get('/api/admin/invitations', requireAuth, requirePermission('invitations:manage'), (_req, res) => {
    const list = store.db.invitations
      .map((inv) => ({
        id: inv.id,
        codeMasked: inv.codeMasked,
        role: inv.role,
        invitedEmail: inv.invitedEmail,
        note: inv.note,
        maxUses: inv.maxUses,
        usedCount: inv.usedCount,
        expiresAt: inv.expiresAt,
        revokedAt: inv.revokedAt,
        createdByName: findUserById(inv.createdById)?.fullName || 'System',
        createdAt: inv.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ success: true, invitations: list });
  });

  app.post('/api/admin/invitations', requireAuth, requirePermission('invitations:manage'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = invitationCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const prefixMap: Record<Role, string> = {
      ADMIN: 'ADM',
      REVIEWER: 'REV',
      PROJECT_LEAD: 'PLD',
      MEMBER: 'MEM',
    };
    const rawCode = generateInvitationCode(prefixMap[parsed.data.role]);
    const now = new Date();
    const record = {
      id: store.nextId('inv'),
      codeHash: hashToken(rawCode),
      codeMasked: maskInvitationCode(rawCode),
      role: parsed.data.role,
      invitedEmail: parsed.data.invitedEmail,
      note: parsed.data.note,
      maxUses: parsed.data.maxUses,
      usedCount: 0,
      expiresAt: new Date(now.getTime() + parsed.data.expiresInDays * 86_400_000).toISOString(),
      createdById: req.user!.id,
      createdAt: now.toISOString(),
    };

    store.db.invitations.unshift(record);
    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'INVITATION_CREATED',
      targetType: 'INVITATION',
      targetId: record.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { role: record.role, maxUses: record.maxUses },
    });

    res.status(201).json({
      success: true,
      rawCode, // Returned once on creation; stored only as SHA-256 hash
      invitation: {
        id: record.id,
        codeMasked: record.codeMasked,
        role: record.role,
        invitedEmail: record.invitedEmail,
        note: record.note,
        maxUses: record.maxUses,
        usedCount: record.usedCount,
        expiresAt: record.expiresAt,
        createdByName: req.user!.fullName,
        createdAt: record.createdAt,
      },
      message: 'Invitation token created. Share it once — only its hash is stored.',
    });
  });

  app.delete('/api/admin/invitations/:id', requireAuth, requirePermission('invitations:manage'), (req: AuthenticatedRequest, res: Response) => {
    const inv = store.db.invitations.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ success: false, message: 'Invitation not found.' });
      return;
    }
    inv.revokedAt = new Date().toISOString();
    store.save();
    res.json({ success: true });
  });

  // Idea governance decisions
  app.post('/api/admin/ideas/:id/assign-reviewer', requireAuth, requirePermission('ideas:assign_reviewer'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }
    const reviewerId = String(req.body?.reviewerId || '');
    const reviewer = findUserById(reviewerId);
    if (!reviewer || (reviewer.role !== 'REVIEWER' && reviewer.role !== 'ADMIN')) {
      res.status(400).json({ success: false, message: 'Select an active Reviewer.' });
      return;
    }
    if (!idea.assignedReviewerIds.includes(reviewer.id)) {
      idea.assignedReviewerIds.push(reviewer.id);
      if (idea.status === 'SUBMITTED') idea.status = 'UNDER_REVIEW';
      idea.updatedAt = new Date().toISOString();
      store.addNotification({
        recipientId: reviewer.id,
        eventType: 'REVIEW_ASSIGNED',
        title: 'New idea assigned for evaluation',
        message: `You were assigned to evaluate "${idea.title}".`,
        actionPath: '/reviewer/assigned-ideas',
      });
      store.save();
    }

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'REVIEWER_ASSIGNED',
      targetType: 'IDEA',
      targetId: idea.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { reviewerId: reviewer.id },
    });

    res.json({ success: true, idea: serializeIdea(idea.id, req.user!.id) });
  });

  app.post('/api/admin/ideas/:id/decision', requireAuth, requirePermission('ideas:decide'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }
    const parsed = adminIdeaDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const now = new Date().toISOString();
    idea.status = parsed.data.decision;
    idea.decisionReason = parsed.data.reason;
    idea.decidedById = req.user!.id;
    idea.decidedAt = now;
    idea.updatedAt = now;

    store.addNotification({
      recipientId: idea.authorId,
      eventType: 'IDEA_DECISION',
      title: `Idea decision: ${parsed.data.decision.replace(/_/g, ' ')}`,
      message: `"${idea.title}" — ${parsed.data.reason}`,
      actionPath: '/member/ideas',
    });

    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: `IDEA_${parsed.data.decision}`,
      targetType: 'IDEA',
      targetId: idea.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { reason: parsed.data.reason },
    });

    realtimeHub.emitToAll('idea:updated', { ideaId: idea.id });

    res.json({ success: true, idea: serializeIdea(idea.id, req.user!.id) });
  });

  app.post('/api/admin/ideas/:id/convert-to-project', requireAuth, requirePermission('projects:convert'), (req: AuthenticatedRequest, res: Response) => {
    const idea = store.db.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found.' });
      return;
    }
    if (idea.status !== 'APPROVED') {
      res.status(400).json({
        success: false,
        code: 'IDEA_NOT_APPROVED',
        message: 'Only Administrator-approved ideas can be converted into projects.',
      });
      return;
    }

    const parsed = adminConvertIdeaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, fieldErrors: formatZodError(parsed.error) });
      return;
    }

    const lead = findUserById(parsed.data.projectLeadId);
    if (!lead || (lead.role !== 'PROJECT_LEAD' && lead.role !== 'ADMIN')) {
      res.status(400).json({ success: false, message: 'Select an active Project Lead.' });
      return;
    }

    const now = new Date().toISOString();
    const project = {
      id: store.nextId('proj'),
      sourceIdeaId: idea.id,
      title: parsed.data.title || idea.title,
      description: parsed.data.description || idea.proposedSolution,
      category: idea.category,
      projectLeadId: lead.id,
      teamMemberIds: [...new Set([idea.authorId, ...parsed.data.teamMemberIds])],
      status: 'PLANNING' as const,
      startDate: now,
      targetDate: parsed.data.targetDate,
      deliveryUpdate: 'Project initialized from Administrator-approved idea.',
      createdAt: now,
      updatedAt: now,
    };

    store.db.projects.unshift(project);
    idea.status = 'CONVERTED_TO_PROJECT';
    idea.linkedProjectId = project.id;
    idea.updatedAt = now;

    store.addNotification({
      recipientId: lead.id,
      eventType: 'PROJECT_ASSIGNED',
      title: 'New project assigned to you',
      message: `You are leading "${project.title}", converted from approved idea.`,
      actionPath: '/lead/projects',
    });

    store.save();

    store.appendAudit({
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: 'IDEA_CONVERTED_TO_PROJECT',
      targetType: 'PROJECT',
      targetId: project.id,
      requestId: req.requestId || store.nextId('req'),
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: { sourceIdeaId: idea.id, projectLeadId: lead.id },
    });

    realtimeHub.emitToAll('project:updated', { projectId: project.id });

    res.status(201).json({ success: true, project: serializeProject(project.id) });
  });

  app.get('/api/admin/audit-logs', requireAuth, requirePermission('audit:read'), (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    let logs = store.db.auditLogs;
    if (search) {
      logs = logs.filter(
        (l) =>
          l.action.toLowerCase().includes(search) ||
          l.actorName.toLowerCase().includes(search) ||
          l.targetId.toLowerCase().includes(search) ||
          l.requestId.toLowerCase().includes(search)
      );
    }
    res.json({ success: true, logs });
  });

  app.get('/api/admin/security-events', requireAuth, requirePermission('security:read'), (_req, res) => {
    res.json({
      success: true,
      events: store.db.securityEvents,
      uploads: store.db.uploadedFiles.map((f) => serializeFile(f.id)).filter(Boolean),
      status: getInfrastructureStatus(),
    });
  });

  // Safe API error handler (never leaks stack traces or internal secrets)
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[IDEORA API Error]', err.message);
    res.status(500).json({
      success: false,
      code: 'UNEXPECTED_SERVER_ERROR',
      message: 'An unexpected error occurred while processing your request.',
    });
  });

  return app;
}
