import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowUp,
  Bell,
  Compass,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  MessageSquare,
  PlusCircle,
  UploadCloud,
} from 'lucide-react';
import { apiRequest, formatBytes, formatDateTime, formatShortDate, statusLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  IDEA_CATEGORIES,
  type CommentRecord,
  type IdeaSummary,
  type NotificationRecord,
  type ProjectSummary,
  type UploadedFileSummary,
} from '../../shared/types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { AccountSecurityPanel } from './AccountSecurityPanel';

export function MemberDashboard() {
  const { user, sseVersion, showToast, showAlert } = useAuth();
  const [tab, setTab] = useState('overview');
  const [ideas, setIdeas] = useState<IdeaSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');

  // Expanded discussion drawer
  const [selectedIdea, setSelectedIdea] = useState<IdeaSummary | null>(null);
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [newComment, setNewComment] = useState('');

  // Submit idea form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(IDEA_CATEGORIES[0]);
  const [problem, setProblem] = useState('');
  const [proposedSolution, setProposedSolution] = useState('');
  const [targetUsers, setTargetUsers] = useState('');
  const [expectedValue, setExpectedValue] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileSummary[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    const query = new URLSearchParams();
    if (search.trim()) query.set('search', search.trim());
    if (categoryFilter !== 'ALL') query.set('category', categoryFilter);
    query.set('sort', sortBy);

    const [idRes, prjRes, ntfRes] = await Promise.all([
      apiRequest<{ ideas: IdeaSummary[] }>(`/api/ideas?${query.toString()}`),
      apiRequest<{ projects: ProjectSummary[] }>('/api/projects'),
      apiRequest<{ notifications: NotificationRecord[] }>('/api/notifications'),
    ]);

    if (idRes.ok && idRes.data.ideas) setIdeas(idRes.data.ideas);
    if (prjRes.ok && prjRes.data.projects) setProjects(prjRes.data.projects);
    if (ntfRes.ok && ntfRes.data.notifications) setNotifications(ntfRes.data.notifications);
  }, [search, categoryFilter, sortBy]);

  useEffect(() => {
    loadData();
  }, [loadData, sseVersion]);

  const openIdeaDetail = async (idea: IdeaSummary) => {
    setSelectedIdea(idea);
    const res = await apiRequest<{ idea: IdeaSummary; comments: CommentRecord[] }>(
      `/api/ideas/${idea.id}`
    );
    if (res.ok) {
      setSelectedIdea(res.data.idea);
      setComments(res.data.comments || []);
    }
  };

  const toggleVote = async (idea: IdeaSummary) => {
    const method = idea.userHasVoted ? 'DELETE' : 'POST';
    const res = await apiRequest(`/api/ideas/${idea.id}/vote`, { method });
    if (res.ok) {
      loadData();
      if (selectedIdea?.id === idea.id) openIdeaDetail(idea);
    }
  };

  const postComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedIdea || !newComment.trim()) return;
    const res = await apiRequest(`/api/ideas/${selectedIdea.id}/comments`, {
      method: 'POST',
      body: { content: newComment.trim() },
    });
    if (res.ok) {
      setNewComment('');
      openIdeaDetail(selectedIdea);
      loadData();
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    const res = await apiRequest<{ file: UploadedFileSummary }>('/api/files/upload', {
      method: 'POST',
      body: formData,
      isFormData: true,
    });
    setUploading(false);
    e.target.value = '';

    if (res.ok && res.data.file) {
      setUploadedFiles((prev) => [...prev, res.data.file]);
      showToast('Scan Passed', `${res.data.file.originalName} released from quarantine.`, 'success');
    } else {
      showAlert({
        type: 'UNAUTHORIZED_ACCESS',
        title: 'File Blocked by Quarantine Scanner',
        message: res.data.message || 'Upload failed security validation.',
        severity: 'error',
        code: res.data.code,
      });
    }
  };

  const handleSubmitIdea = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitting(true);
    const res = await apiRequest('/api/ideas', {
      method: 'POST',
      body: {
        title,
        category,
        problem,
        proposedSolution,
        targetUsers,
        expectedValue,
        attachmentIds: uploadedFiles.map((f) => f.id),
      },
    });
    setSubmitting(false);

    if (res.ok) {
      setTitle('');
      setProblem('');
      setProposedSolution('');
      setTargetUsers('');
      setExpectedValue('');
      setUploadedFiles([]);
      showToast('Proposal Submitted', 'Idea entered the governance workflow.', 'success');
      setTab('discover');
      loadData();
    } else {
      if (res.data.fieldErrors) setFieldErrors(res.data.fieldErrors);
      showToast('Validation Error', res.data.message || 'Check highlighted fields.', 'error');
    }
  };

  const myIdeas = ideas.filter((i) => i.authorId === user?.id);
  const myVotesCount = ideas.filter((i) => i.userHasVoted).length;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'discover', label: 'Discover Ideas', Icon: Compass },
    { id: 'submit', label: 'Submit Idea', Icon: PlusCircle },
    { id: 'my-ideas', label: 'My Ideas', Icon: Lightbulb, badge: myIdeas.length },
    { id: 'projects', label: 'Projects', Icon: FolderKanban },
    { id: 'notifications', label: 'Notifications', Icon: Bell, badge: unreadCount },
    { id: 'security', label: 'Security & MFA', Icon: KeyRound },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      pageTitle="Member Innovation Workspace"
      pageSubtitle="Submit proposals, collaborate through peer feedback, and track approved initiatives"
      unreadNotifications={unreadCount}
      onOpenNotifications={() => setTab('notifications')}
      headerAction={
        <button
          type="button"
          onClick={() => setTab('submit')}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#438BFF] px-3.5 py-2 text-xs font-semibold text-[#090B10]"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          New Idea
        </button>
      }
    >
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'My Submitted Ideas', value: myIdeas.length },
              { label: 'My Active Votes', value: myVotesCount },
              { label: 'Total Proposals', value: ideas.length },
              { label: 'Launched / Visible Projects', value: projects.length },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#293548] bg-[#111722] p-5">
                <p className="text-xs text-[#A5B0C0]">{k.label}</p>
                <p className="mt-2 font-mono text-3xl font-semibold text-[#F5F7FA] tabular-nums">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Recent Community Proposals
              </h2>
              <button
                type="button"
                onClick={() => setTab('discover')}
                className="text-xs font-medium text-[#438BFF] hover:underline"
              >
                Explore all
              </button>
            </div>
            <div className="mt-4 divide-y divide-[#293548]">
              {ideas.slice(0, 5).map((idea) => (
                <div key={idea.id} className="flex items-center justify-between gap-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTab('discover');
                      openIdeaDetail(idea);
                    }}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate text-sm font-medium text-[#F5F7FA] hover:text-[#438BFF]">
                      {idea.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A5B0C0]">
                      {idea.category} · {statusLabel(idea.status)} · by {idea.authorName}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVote(idea)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                      idea.userHasVoted
                        ? 'border-[#438BFF] bg-[#438BFF]/20 text-[#F5F7FA]'
                        : 'border-[#293548] bg-[#0D1320] text-[#A5B0C0] hover:text-[#F5F7FA]'
                    }`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                    {idea.voteCount}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {(tab === 'discover' || tab === 'my-ideas') && (
        <div className="space-y-5">
          {tab === 'discover' && (
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ideas by title, problem, or author…"
                className="min-w-[220px] flex-1 rounded-lg border border-[#293548] bg-[#111722] px-3.5 py-2 text-sm text-[#F5F7FA]"
              />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-[#293548] bg-[#111722] px-3 py-2 text-sm text-[#F5F7FA]"
              >
                <option value="ALL">All Categories</option>
                {IDEA_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded-lg border border-[#293548] bg-[#111722] px-3 py-2 text-sm text-[#F5F7FA]"
              >
                <option value="newest">Newest</option>
                <option value="votes">Most Voted</option>
                <option value="comments">Most Discussed</option>
              </select>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              {(tab === 'my-ideas' ? myIdeas : ideas).map((idea) => (
                <article
                  key={idea.id}
                  className="rounded-xl border border-[#293548] bg-[#111722] p-5 transition-colors hover:border-[#3d4f6a]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#A5B0C0]">
                        {idea.category} · {statusLabel(idea.status)} · {formatShortDate(idea.createdAt)}
                      </p>
                      <button
                        type="button"
                        onClick={() => openIdeaDetail(idea)}
                        className="mt-1.5 block text-left font-display text-lg font-semibold text-[#F5F7FA] hover:text-[#438BFF]"
                      >
                        {idea.title}
                      </button>
                      <p className="mt-1.5 line-clamp-2 text-sm text-[#A5B0C0]">{idea.problem}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleVote(idea)}
                      aria-label={`Upvote ${idea.title}`}
                      className={`inline-flex shrink-0 flex-col items-center rounded-lg border px-3 py-2 font-mono text-xs tabular-nums ${
                        idea.userHasVoted
                          ? 'border-[#438BFF] bg-[#438BFF]/20 text-[#F5F7FA]'
                          : 'border-[#293548] bg-[#0D1320] text-[#A5B0C0]'
                      }`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      {idea.voteCount}
                    </button>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#293548] pt-3 text-xs text-[#A5B0C0]">
                    <span>Author: {idea.authorName}</span>
                    <button
                      type="button"
                      onClick={() => openIdeaDetail(idea)}
                      className="inline-flex items-center gap-1.5 text-[#438BFF] hover:underline"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      {idea.commentCount} comments
                    </button>
                  </div>
                </article>
              ))}
              {(tab === 'my-ideas' ? myIdeas : ideas).length === 0 && (
                <div className="rounded-xl border border-[#293548] bg-[#111722] p-10 text-center text-sm text-[#A5B0C0]">
                  No ideas match your current view.
                </div>
              )}
            </div>

            {/* Selected Idea Details & Discussions */}
            <div className="rounded-xl border border-[#293548] bg-[#111722] p-5">
              {!selectedIdea ? (
                <p className="py-8 text-center text-xs text-[#A5B0C0]">
                  Select any proposal to inspect full details, attachments, and discussions.
                </p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs text-[#438BFF]">{statusLabel(selectedIdea.status)}</p>
                    <h3 className="mt-1 font-display text-base font-semibold text-[#F5F7FA]">
                      {selectedIdea.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#A5B0C0]">
                      <strong className="text-[#F5F7FA]">Solution:</strong>{' '}
                      {selectedIdea.proposedSolution}
                    </p>
                    <p className="mt-1.5 text-xs text-[#A5B0C0]">
                      <strong className="text-[#F5F7FA]">Expected Value:</strong>{' '}
                      {selectedIdea.expectedValue}
                    </p>
                    <p className="mt-2 text-[11px] text-[#7C8AA0]">
                      Community voting informs reviewers; final approval requires Administrator review.
                    </p>
                  </div>

                  {selectedIdea.attachments.length > 0 && (
                    <div className="border-t border-[#293548] pt-3">
                      <p className="text-xs font-semibold text-[#F5F7FA]">Verified Attachments</p>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {selectedIdea.attachments.map((f) => (
                          <li key={f.id} className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[#A5B0C0]">{f.originalName}</span>
                            {f.downloadUrl && (
                              <a
                                href={f.downloadUrl}
                                className="shrink-0 text-[#39D5D6] hover:underline"
                              >
                                Download
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="border-t border-[#293548] pt-3">
                    <p className="text-xs font-semibold text-[#F5F7FA]">Discussion</p>
                    <div className="mt-3 max-h-60 space-y-3 overflow-y-auto pr-1">
                      {comments.map((c) => (
                        <div key={c.id} className="rounded-lg border border-[#293548] bg-[#0D1320] p-3 text-xs">
                          <div className="flex justify-between text-[#7C8AA0]">
                            <span className="font-semibold text-[#F5F7FA]">{c.authorName}</span>
                            <span>{formatShortDate(c.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-[#A5B0C0]">{c.content}</p>
                        </div>
                      ))}
                      {comments.length === 0 && (
                        <p className="text-xs text-[#7C8AA0]">No comments yet.</p>
                      )}
                    </div>

                    <form onSubmit={postComment} className="mt-3 space-y-2">
                      <textarea
                        rows={2}
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        placeholder="Add technical feedback or suggestion…"
                        className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-xs text-[#F5F7FA]"
                      />
                      <button
                        type="submit"
                        className="w-full rounded-lg bg-[#438BFF] px-3 py-2 text-xs font-semibold text-[#090B10]"
                      >
                        Post Comment
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'submit' && (
        <div className="mx-auto max-w-3xl rounded-xl border border-[#293548] bg-[#111722] p-6 sm:p-8">
          <h2 className="font-display text-xl font-bold text-[#F5F7FA]">Submit Engineering Idea</h2>
          <p className="mt-1 text-xs text-[#A5B0C0]">
            Attachments pass through an isolated quarantine scanner (magic bytes, MIME check, EICAR detection) before acceptance.
          </p>

          <form onSubmit={handleSubmitIdea} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="idea-title" className="text-sm font-medium text-[#F5F7FA]">
                  Title
                </label>
                <input
                  id="idea-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Zero-Downtime Key Rotation Helper"
                  className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                />
                {fieldErrors.title && <p className="text-xs text-[#EF4444]">{fieldErrors.title}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="idea-cat" className="text-sm font-medium text-[#F5F7FA]">
                  Category
                </label>
                <select
                  id="idea-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                >
                  {IDEA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="idea-problem" className="text-sm font-medium text-[#F5F7FA]">
                Problem Statement
              </label>
              <textarea
                id="idea-problem"
                required
                rows={3}
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
              />
              {fieldErrors.problem && <p className="text-xs text-[#EF4444]">{fieldErrors.problem}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="idea-sol" className="text-sm font-medium text-[#F5F7FA]">
                Proposed Solution
              </label>
              <textarea
                id="idea-sol"
                required
                rows={3}
                value={proposedSolution}
                onChange={(e) => setProposedSolution(e.target.value)}
                className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
              />
              {fieldErrors.proposedSolution && (
                <p className="text-xs text-[#EF4444]">{fieldErrors.proposedSolution}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="idea-users" className="text-sm font-medium text-[#F5F7FA]">
                  Target Users
                </label>
                <input
                  id="idea-users"
                  required
                  value={targetUsers}
                  onChange={(e) => setTargetUsers(e.target.value)}
                  className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="idea-val" className="text-sm font-medium text-[#F5F7FA]">
                  Expected Value
                </label>
                <input
                  id="idea-val"
                  required
                  value={expectedValue}
                  onChange={(e) => setExpectedValue(e.target.value)}
                  className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                />
              </div>
            </div>

            {/* Secure Quarantine File Uploader */}
            <div className="rounded-lg border border-dashed border-[#293548] bg-[#0D1320] p-4">
              <label className="flex cursor-pointer items-center gap-3 text-sm text-[#A5B0C0]">
                <UploadCloud className="h-5 w-5 text-[#438BFF]" />
                <span>
                  {uploading
                    ? 'Quarantining and scanning file…'
                    : 'Attach supporting document (.pdf, .png, .jpg, .txt, .md, .csv, .json — max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.txt,.md,.csv,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {uploadedFiles.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[#39D5D6]">
                  {uploadedFiles.map((f) => (
                    <li key={f.id} className="font-mono">
                      ✓ {f.originalName} ({formatBytes(f.sizeBytes)}) — CLEAN
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || uploading}
              className="rounded-lg bg-[#438BFF] px-6 py-2.5 text-sm font-semibold text-[#090B10] disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Submit Proposal'}
            </button>
          </form>
        </div>
      )}

      {tab === 'projects' && (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-[#293548] bg-[#111722] p-5">
              <p className="text-xs text-[#A5B0C0]">
                {p.category} · {statusLabel(p.status)}
              </p>
              <h3 className="mt-2 font-display text-base font-semibold text-[#F5F7FA]">{p.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A5B0C0]">{p.description}</p>
              <p className="mt-4 font-mono text-xs text-[#39D5D6] tabular-nums">
                {p.completionPercent}% complete · Lead: {p.projectLeadName}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
          <div className="flex items-center justify-between border-b border-[#293548] pb-4">
            <h2 className="font-display text-base font-semibold text-[#F5F7FA]">Notifications</h2>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/notifications/read-all', { method: 'POST' });
                loadData();
              }}
              className="text-xs text-[#438BFF] hover:underline"
            >
              Mark all read
            </button>
          </div>
          <div className="divide-y divide-[#293548]">
            {notifications.map((n) => (
              <div key={n.id} className="py-3.5 text-xs">
                <p className={n.read ? 'text-[#A5B0C0]' : 'font-semibold text-[#F5F7FA]'}>{n.title}</p>
                <p className="mt-1 text-[#A5B0C0]">{n.message}</p>
                <p className="mt-1 font-mono text-[11px] text-[#7C8AA0]">
                  {formatDateTime(n.createdAt)}
                </p>
              </div>
            ))}
            {notifications.length === 0 && (
              <p className="py-6 text-center text-xs text-[#A5B0C0]">No notifications yet.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'security' && <AccountSecurityPanel />}
    </DashboardShell>
  );
}
