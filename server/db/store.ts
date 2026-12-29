import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountStatus,
  AuditLogRecord,
  CommentRecord,
  EvaluationRecommendation,
  IdeaStatus,
  MilestoneRecord,
  NotificationRecord,
  ProjectStatus,
  Role,
  SecurityEventRecord,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from '../../src/shared/types';

export interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: Role;
  requestedRole: Role;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaSecretEncrypted?: string;
  mfaPendingSecretEncrypted?: string;
  mfaRecoveryCodeHashes: string[];
  profile: UserProfile;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string;
  ipAddress: string;
  rememberMe: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface StoredEmailVerification {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  consumedAt?: string;
  createdAt: string;
}

export interface StoredPasswordReset {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  consumedAt?: string;
  createdAt: string;
}

export interface StoredAccountApproval {
  id: string;
  userId: string;
  requestedRole: Role;
  assignedRole?: Role;
  invitationCodeMasked?: string;
  invitationUsed: boolean;
  reviewedBy?: string;
  decision?: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
  reason?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface StoredInvitation {
  id: string;
  codeHash: string;
  codeMasked: string;
  role: Role;
  invitedEmail?: string;
  note?: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  revokedAt?: string;
  createdById: string;
  createdAt: string;
}

export interface StoredUploadedFile {
  id: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: 'CLEAN' | 'QUARANTINED' | 'REJECTED';
  scanEngine: string;
  scanDetails: string;
  uploaderId: string;
  createdAt: string;
}

export interface StoredIdea {
  id: string;
  title: string;
  problem: string;
  proposedSolution: string;
  targetUsers: string;
  expectedValue: string;
  category: string;
  authorId: string;
  attachmentIds: string[];
  status: IdeaStatus;
  assignedReviewerIds: string[];
  decisionReason?: string;
  decidedById?: string;
  decidedAt?: string;
  linkedProjectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredVote {
  id: string;
  userId: string;
  ideaId: string;
  createdAt: string;
}

export interface StoredEvaluation {
  id: string;
  ideaId: string;
  reviewerId: string;
  feasibility: number;
  expectedImpact: number;
  usefulness: number;
  complexity: number;
  requiredResources: string;
  notes: string;
  recommendation: EvaluationRecommendation;
  createdAt: string;
  updatedAt: string;
}

export interface StoredProject {
  id: string;
  sourceIdeaId: string;
  title: string;
  description: string;
  category: string;
  projectLeadId: string;
  teamMemberIds: string[];
  status: ProjectStatus;
  startDate: string;
  targetDate: string;
  imageUrl?: string;
  deliveryUpdate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  ownerId: string;
  priority: TaskPriority;
  deadline: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StoredMilestone {
  id: string;
  projectId: string;
  title: string;
  targetDate: string;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface IdeoraDatabase {
  schemaVersion: number;
  users: StoredUser[];
  sessions: StoredSession[];
  emailVerifications: StoredEmailVerification[];
  passwordResets: StoredPasswordReset[];
  accountApprovals: StoredAccountApproval[];
  invitations: StoredInvitation[];
  uploadedFiles: StoredUploadedFile[];
  ideas: StoredIdea[];
  votes: StoredVote[];
  comments: CommentRecord[];
  evaluations: StoredEvaluation[];
  projects: StoredProject[];
  tasks: StoredTask[];
  milestones: StoredMilestone[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  securityEvents: SecurityEventRecord[];
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'ideora-store.json');

function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function buildEmptyDatabase(): IdeoraDatabase {
  return {
    schemaVersion: 2,
    users: [],
    sessions: [],
    emailVerifications: [],
    passwordResets: [],
    accountApprovals: [],
    invitations: [],
    uploadedFiles: [],
    ideas: [],
    votes: [],
    comments: [],
    evaluations: [],
    projects: [],
    tasks: [],
    milestones: [],
    notifications: [],
    auditLogs: [],
    securityEvents: [],
  };
}

class IdeoraStore {
  private data: IdeoraDatabase;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.data = this.load();
    this.pruneExpired();
  }

  private load(): IdeoraDatabase {
    // A missing store is a first-run condition. A present but invalid store is
    // a recovery condition and must never be silently overwritten.
    if (!fs.existsSync(STORE_PATH)) {
      const empty = buildEmptyDatabase();
      this.persistSync(empty);
      return empty;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown read/parse error';
      throw new Error(`IDEORA data store is unreadable at ${STORE_PATH}. Preserve the file and restore it from a verified backup. Details: ${detail}`);
    }

    const candidate = parsed as Partial<IdeoraDatabase> | null;
    const requiredArrays: (keyof IdeoraDatabase)[] = [
      'users', 'sessions', 'emailVerifications', 'passwordResets',
      'accountApprovals', 'invitations', 'uploadedFiles', 'ideas', 'votes',
      'comments', 'evaluations', 'projects', 'tasks', 'milestones',
      'notifications', 'auditLogs', 'securityEvents',
    ];

    if (
      !candidate ||
      candidate.schemaVersion !== 2 ||
      requiredArrays.some((field) => !Array.isArray(candidate[field]))
    ) {
      throw new Error(`IDEORA data store at ${STORE_PATH} has an unsupported or invalid schema. Preserve the file and run a verified recovery or migration; it was not overwritten.`);
    }

    return candidate as IdeoraDatabase;
  }

  private persistSync(snapshot: IdeoraDatabase = this.data): void {
    const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  }

  get db(): IdeoraDatabase {
    return this.data;
  }

  save(): void {
    this.persistSync(this.data);
  }

  nextId(prefix: string): string {
    return createId(prefix);
  }

  pruneExpired(): void {
    const nowMs = Date.now();
    let changed = false;

    const beforeSessions = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(
      (s) => !s.revokedAt && new Date(s.expiresAt).getTime() > nowMs
    );
    if (this.data.sessions.length !== beforeSessions) changed = true;

    const beforeVer = this.data.emailVerifications.length;
    this.data.emailVerifications = this.data.emailVerifications.filter(
      (v) => new Date(v.expiresAt).getTime() > nowMs - 86_400_000
    );
    if (this.data.emailVerifications.length !== beforeVer) changed = true;

    const beforeReset = this.data.passwordResets.length;
    this.data.passwordResets = this.data.passwordResets.filter(
      (r) => new Date(r.expiresAt).getTime() > nowMs - 86_400_000
    );
    if (this.data.passwordResets.length !== beforeReset) changed = true;

    if (changed) this.save();
  }

  hasAdminAccount(): boolean {
    return this.data.users.some((u) => u.role === 'ADMIN' && u.accountStatus === 'ACTIVE');
  }

  appendAudit(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const record: AuditLogRecord = {
      ...entry,
      id: this.nextId('aud'),
      createdAt: new Date().toISOString(),
    };
    this.data.auditLogs.unshift(record);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs.length = 500;
    }
    this.save();
    return record;
  }

  appendSecurityEvent(entry: Omit<SecurityEventRecord, 'id' | 'createdAt'>): SecurityEventRecord {
    const record: SecurityEventRecord = {
      ...entry,
      id: this.nextId('sec'),
      createdAt: new Date().toISOString(),
    };
    this.data.securityEvents.unshift(record);
    if (this.data.securityEvents.length > 300) {
      this.data.securityEvents.length = 300;
    }
    this.save();
    return record;
  }

  addNotification(entry: Omit<NotificationRecord, 'id' | 'read' | 'createdAt'>): NotificationRecord {
    const record: NotificationRecord = {
      ...entry,
      id: this.nextId('ntf'),
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(record);
    if (this.data.notifications.length > 500) {
      this.data.notifications.length = 500;
    }
    this.save();
    return record;
  }
}

export const store = new IdeoraStore();
