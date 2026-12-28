import type { Role } from '../../src/shared/types';

export type Permission =
  | 'platform:manage'
  | 'users:approve'
  | 'users:assign_role'
  | 'users:suspend'
  | 'invitations:manage'
  | 'audit:read'
  | 'security:read'
  | 'ideas:create'
  | 'ideas:read_public'
  | 'ideas:vote'
  | 'ideas:comment'
  | 'ideas:decide'
  | 'ideas:assign_reviewer'
  | 'ideas:evaluate_assigned'
  | 'projects:convert'
  | 'projects:read_all'
  | 'projects:manage_assigned'
  | 'files:upload';

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: [
    'platform:manage',
    'users:approve',
    'users:assign_role',
    'users:suspend',
    'invitations:manage',
    'audit:read',
    'security:read',
    'ideas:create',
    'ideas:read_public',
    'ideas:vote',
    'ideas:comment',
    'ideas:decide',
    'ideas:assign_reviewer',
    'projects:convert',
    'projects:read_all',
    'files:upload',
  ],
  MEMBER: [
    'ideas:create',
    'ideas:read_public',
    'ideas:vote',
    'ideas:comment',
    'files:upload',
  ],
  REVIEWER: [
    'ideas:read_public',
    'ideas:comment',
    'ideas:evaluate_assigned',
    'files:upload',
  ],
  PROJECT_LEAD: [
    'ideas:read_public',
    'ideas:vote',
    'ideas:comment',
    'projects:manage_assigned',
    'files:upload',
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function canAccessIdeaForEvaluation(
  user: { id: string; role: Role },
  idea: { assignedReviewerIds: string[] }
): boolean {
  if (user.role === 'ADMIN') return true;
  if (user.role !== 'REVIEWER') return false;
  return idea.assignedReviewerIds.includes(user.id);
}

export function canManageProject(
  user: { id: string; role: Role },
  project: { projectLeadId: string }
): boolean {
  if (user.role === 'ADMIN') return true;
  if (user.role !== 'PROJECT_LEAD') return false;
  return project.projectLeadId === user.id;
}

export function canViewProject(
  user: { id: string; role: Role },
  project: { projectLeadId: string; teamMemberIds: string[]; status: string }
): boolean {
  if (user.role === 'ADMIN') return true;
  if (project.status === 'COMPLETED' || project.status === 'LAUNCHED') return true;
  if (project.projectLeadId === user.id) return true;
  return project.teamMemberIds.includes(user.id);
}
