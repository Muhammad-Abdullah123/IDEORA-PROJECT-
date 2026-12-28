import { z } from 'zod';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, evaluatePasswordPolicy } from './passwordPolicy';

const emailSchema = z
  .string()
  .trim()
  .min(5, 'Enter a valid official email address.')
  .max(254, 'Email address is too long.')
  .email('Enter a valid official email address.')
  .transform((val) => val.toLowerCase());

const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
  .max(MAX_PASSWORD_LENGTH, `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`)
  .superRefine((val, ctx) => {
    const result = evaluatePasswordPolicy(val);
    if (!result.isValid) {
      for (const issue of result.issues) {
        ctx.addIssue({ code: 'custom', message: issue });
      }
    }
  });

const stringListSchema = z
  .union([z.array(z.string().trim().min(1).max(60)), z.string()])
  .transform((val) => {
    const items = Array.isArray(val) ? val : val.split(',');
    return [...new Set(items.map((s) => s.trim()).filter(Boolean))].slice(0, 15);
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(MAX_PASSWORD_LENGTH),
  rememberMe: z.boolean().optional().default(false),
  expectedPortalRole: z.enum(['ADMIN', 'MEMBER', 'REVIEWER', 'PROJECT_LEAD']).optional(),
  mfaCode: z.string().trim().max(16).optional(),
});

export const memberRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    department: z.string().trim().min(2, 'Select or enter your department.').max(100),
    skills: stringListSchema.refine((arr) => arr.length >= 1, 'Add at least one technical skill.'),
    areasOfInterest: stringListSchema.refine(
      (arr) => arr.length >= 1,
      'Add at least one area of interest.'
    ),
    privacyAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must agree to the privacy and security policy.' }),
    } as never),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const reviewerRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    expertise: z.string().trim().min(2, 'Specify your primary expertise.').max(140),
    technicalSkills: stringListSchema.refine(
      (arr) => arr.length >= 1,
      'Add at least one technical skill.'
    ),
    evaluationCategories: stringListSchema.refine(
      (arr) => arr.length >= 1,
      'Select at least one evaluation category.'
    ),
    invitationToken: z
      .string()
      .trim()
      .min(8, 'A valid reviewer invitation token is required.')
      .max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const projectLeadRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    department: z.string().trim().min(2, 'Department is required.').max(100),
    professionalSkills: stringListSchema.refine(
      (arr) => arr.length >= 1,
      'Add at least one professional skill.'
    ),
    projectExperience: z
      .string()
      .trim()
      .min(15, 'Summarize relevant engineering leadership experience (min 15 chars).')
      .max(1000),
    invitationToken: z
      .string()
      .trim()
      .min(8, 'A valid project lead invitation token is required.')
      .max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const adminProvisionSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    organization: z.string().trim().min(2, 'Organization name is required.').max(120),
    provisioningToken: z.string().trim().max(128).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'Verification token is invalid.').max(256),
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Reset token is invalid.').max(256),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const ideaCreateSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters.').max(120),
  problem: z.string().trim().min(20, 'Describe the problem clearly (min 20 chars).').max(2000),
  proposedSolution: z
    .string()
    .trim()
    .min(20, 'Describe the proposed solution (min 20 chars).')
    .max(3000),
  targetUsers: z.string().trim().min(4, 'Specify target users or teams.').max(300),
  expectedValue: z.string().trim().min(10, 'Describe the expected business or engineering value.').max(1000),
  category: z.string().trim().min(2, 'Select a category.').max(80),
  attachmentIds: z.array(z.string().trim().min(1).max(80)).max(5).optional().default([]),
});

export const commentCreateSchema = z.object({
  content: z.string().trim().min(2, 'Comment cannot be empty.').max(1500),
  parentCommentId: z.string().trim().min(1).max(80).nullable().optional(),
});

export const evaluationCreateSchema = z.object({
  feasibility: z.number().int().min(1).max(5),
  expectedImpact: z.number().int().min(1).max(5),
  usefulness: z.number().int().min(1).max(5),
  complexity: z.number().int().min(1).max(5),
  requiredResources: z.string().trim().min(5, 'Specify resource estimate.').max(600),
  notes: z.string().trim().min(15, 'Add structured evaluation notes (min 15 chars).').max(2500),
  recommendation: z.enum(['RECOMMEND_APPROVAL', 'REQUEST_REVISION', 'RECOMMEND_REJECTION']),
});

export const adminApprovalDecisionSchema = z.object({
  assignedRole: z.enum(['ADMIN', 'MEMBER', 'REVIEWER', 'PROJECT_LEAD']).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const adminRoleAssignSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER', 'REVIEWER', 'PROJECT_LEAD']),
  reason: z.string().trim().min(5, 'Include an audit reason for this role change.').max(400),
});

export const adminIdeaDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'CHANGES_REQUESTED']),
  reason: z.string().trim().min(5, 'Provide a decision rationale for the audit log.').max(800),
});

export const adminConvertIdeaSchema = z.object({
  title: z.string().trim().min(4).max(120).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  projectLeadId: z.string().trim().min(1, 'Assign a project lead.'),
  teamMemberIds: z.array(z.string().trim().min(1)).optional().default([]),
  targetDate: z.string().trim().min(4, 'Target launch date is required.'),
});

export const invitationCreateSchema = z.object({
  role: z.enum(['ADMIN', 'REVIEWER', 'PROJECT_LEAD', 'MEMBER']),
  invitedEmail: emailSchema.optional().or(z.literal('')).transform((v) => v || undefined),
  note: z.string().trim().max(240).optional(),
  maxUses: z.number().int().min(1).max(20).default(1),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(3, 'Task title is required.').max(140),
  description: z.string().trim().min(5).max(1200).optional().default('Engineering task scoped under project milestone.'),
  ownerId: z.string().trim().min(1, 'Assign an owner.'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  deadline: z.string().trim().min(4, 'Select a due date.'),
});

export const taskUpdateSchema = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  ownerId: z.string().trim().min(1).optional(),
  deadline: z.string().trim().min(4).optional(),
  title: z.string().trim().min(3).max(140).optional(),
});

export const milestoneCreateSchema = z.object({
  title: z.string().trim().min(3, 'Milestone title is required.').max(140),
  targetDate: z.string().trim().min(4, 'Select a target date.'),
});

export const projectUpdateSchema = z.object({
  status: z.enum(['PLANNING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'LAUNCHED']).optional(),
  deliveryUpdate: z.string().trim().max(1500).optional(),
  teamMemberIds: z.array(z.string().trim().min(1)).optional(),
});

export function formatZodError(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}
