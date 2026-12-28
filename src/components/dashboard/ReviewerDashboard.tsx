import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ClipboardCheck, History, KeyRound, LayoutDashboard, ListChecks } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, statusLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { EvaluationRecord, EvaluationRecommendation, IdeaSummary } from '../../shared/types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { AccountSecurityPanel } from './AccountSecurityPanel';

export function ReviewerDashboard() {
  const { sseVersion, showToast, showAlert } = useAuth();
  const [tab, setTab] = useState('assigned');
  const [assignedIdeas, setAssignedIdeas] = useState<IdeaSummary[]>([]);
  const [history, setHistory] = useState<EvaluationRecord[]>([]);
  const [selectedIdea, setSelectedIdea] = useState<IdeaSummary | null>(null);

  // Evaluation form state
  const [feasibility, setFeasibility] = useState(4);
  const [expectedImpact, setExpectedImpact] = useState(4);
  const [usefulness, setUsefulness] = useState(4);
  const [complexity, setComplexity] = useState(3);
  const [requiredResources, setRequiredResources] = useState('');
  const [notes, setNotes] = useState('');
  const [recommendation, setRecommendation] = useState<EvaluationRecommendation>('RECOMMEND_APPROVAL');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    const [assRes, histRes] = await Promise.all([
      apiRequest<{ ideas: IdeaSummary[] }>('/api/reviewer/assigned-ideas'),
      apiRequest<{ evaluations: EvaluationRecord[] }>('/api/reviewer/history'),
    ]);
    if (assRes.ok && assRes.data.ideas) {
      setAssignedIdeas(assRes.data.ideas);
      if (!selectedIdea && assRes.data.ideas.length > 0) {
        setSelectedIdea(assRes.data.ideas[0]);
      }
    }
    if (histRes.ok && histRes.data.evaluations) setHistory(histRes.data.evaluations);
  }, [selectedIdea]);

  useEffect(() => {
    loadData();
  }, [loadData, sseVersion]);

  const handleSubmitEvaluation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedIdea) return;
    setSubmitting(true);
    const res = await apiRequest(`/api/reviewer/ideas/${selectedIdea.id}/evaluations`, {
      method: 'POST',
      body: {
        feasibility,
        expectedImpact,
        usefulness,
        complexity,
        requiredResources,
        notes,
        recommendation,
      },
    });
    setSubmitting(false);

    if (res.ok) {
      setRequiredResources('');
      setNotes('');
      showToast('Evaluation Recorded', 'Recommendation sent to Administrators.', 'success');
      loadData();
    } else {
      showAlert({
        type: 'UNAUTHORIZED_ACCESS',
        title: 'Evaluation Rejected',
        message: res.data.message || 'You can only evaluate ideas assigned to you.',
        severity: 'error',
        code: res.data.code,
      });
    }
  };

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'assigned', label: 'Assigned Queue', Icon: ListChecks, badge: assignedIdeas.length },
    { id: 'history', label: 'Evaluation History', Icon: History, badge: history.length },
    { id: 'security', label: 'Security & MFA', Icon: KeyRound },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      pageTitle="Reviewer Evaluation Workspace"
      pageSubtitle="Evaluate only assigned proposals on feasibility, impact, usefulness, and complexity"
    >
      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-5">
            <p className="text-xs text-[#A5B0C0]">Assigned Proposals</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#9B7BFF] tabular-nums">
              {assignedIdeas.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-5">
            <p className="text-xs text-[#A5B0C0]">Completed Evaluations</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#F5F7FA] tabular-nums">
              {history.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-5">
            <p className="text-xs text-[#A5B0C0]">Governance Rule</p>
            <p className="mt-2 text-xs leading-relaxed text-[#A5B0C0]">
              Reviewers recommend outcomes. Only Administrators can issue final idea approvals.
            </p>
          </div>
        </div>
      )}

      {tab === 'assigned' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3">
            {assignedIdeas.map((idea) => {
              const active = selectedIdea?.id === idea.id;
              return (
                <button
                  key={idea.id}
                  type="button"
                  onClick={() => setSelectedIdea(idea)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#9B7BFF] bg-[#192333]'
                      : 'border-[#293548] bg-[#111722] hover:border-[#3d4f6a]'
                  }`}
                >
                  <p className="text-xs text-[#9B7BFF]">{statusLabel(idea.status)}</p>
                  <p className="mt-1 font-display text-sm font-semibold text-[#F5F7FA]">
                    {idea.title}
                  </p>
                  <p className="mt-1 text-xs text-[#A5B0C0]">
                    {idea.category} · {formatShortDate(idea.createdAt)}
                  </p>
                </button>
              );
            })}
            {assignedIdeas.length === 0 && (
              <div className="rounded-xl border border-[#293548] bg-[#111722] p-8 text-center text-xs text-[#A5B0C0]">
                No ideas are currently assigned to you by an Administrator.
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            {selectedIdea ? (
              <form
                onSubmit={handleSubmitEvaluation}
                className="space-y-5 rounded-xl border border-[#293548] bg-[#111722] p-6"
              >
                <div className="border-b border-[#293548] pb-4">
                  <p className="text-xs text-[#9B7BFF]">Structured Technical Review</p>
                  <h2 className="mt-1 font-display text-xl font-bold text-[#F5F7FA]">
                    {selectedIdea.title}
                  </h2>
                  <p className="mt-2 text-sm text-[#A5B0C0]">{selectedIdea.problem}</p>
                  <p className="mt-2 text-sm text-[#F5F7FA]">
                    <span className="text-[#A5B0C0]">Proposed solution: </span>
                    {selectedIdea.proposedSolution}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    { label: 'Feasibility', val: feasibility, set: setFeasibility },
                    { label: 'Expected Impact', val: expectedImpact, set: setExpectedImpact },
                    { label: 'Usefulness', val: usefulness, set: setUsefulness },
                    { label: 'Implementation Complexity', val: complexity, set: setComplexity },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <label className="font-medium text-[#F5F7FA]">{item.label}</label>
                        <span className="font-mono text-[#9B7BFF] tabular-nums">{item.val}/5</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-[#9B7BFF]"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ev-res" className="text-sm font-medium text-[#F5F7FA]">
                    Estimated Resources
                  </label>
                  <input
                    id="ev-res"
                    required
                    value={requiredResources}
                    onChange={(e) => setRequiredResources(e.target.value)}
                    placeholder="e.g. 2 backend engineers, 1 security reviewer, 4 weeks"
                    className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ev-notes" className="text-sm font-medium text-[#F5F7FA]">
                    Evaluation Notes
                  </label>
                  <textarea
                    id="ev-notes"
                    required
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Assess security posture, operational trade-offs, and scalability risks."
                    className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ev-rec" className="text-sm font-medium text-[#F5F7FA]">
                    Recommendation
                  </label>
                  <select
                    id="ev-rec"
                    value={recommendation}
                    onChange={(e) => setRecommendation(e.target.value as EvaluationRecommendation)}
                    className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
                  >
                    <option value="RECOMMEND_APPROVAL">Recommend Approval</option>
                    <option value="REQUEST_REVISION">Request Revision</option>
                    <option value="RECOMMEND_REJECTION">Recommend Rejection</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9B7BFF] px-5 py-2.5 text-sm font-semibold text-[#090B10] disabled:opacity-50"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  {submitting ? 'Submitting…' : 'Submit Evaluation'}
                </button>
              </form>
            ) : (
              <div className="rounded-xl border border-[#293548] bg-[#111722] p-10 text-center text-sm text-[#A5B0C0]">
                Select an assigned idea to begin evaluation.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
              <tr>
                <th className="px-6 py-3">Idea</th>
                <th className="px-4 py-3 text-right">Feasibility</th>
                <th className="px-4 py-3 text-right">Impact</th>
                <th className="px-4 py-3">Recommendation</th>
                <th className="px-6 py-3 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#293548]">
              {history.map((e) => (
                <tr key={e.id}>
                  <td className="px-6 py-3 font-medium text-[#F5F7FA]">{e.ideaTitle}</td>
                  <td className="px-4 py-3 text-right font-mono text-[#F5F7FA] tabular-nums">
                    {e.feasibility}/5
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[#F5F7FA] tabular-nums">
                    {e.expectedImpact}/5
                  </td>
                  <td className="px-4 py-3 text-[#9B7BFF]">{statusLabel(e.recommendation)}</td>
                  <td className="px-6 py-3 text-right font-mono text-[#A5B0C0] tabular-nums">
                    {formatDateTime(e.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'security' && <AccountSecurityPanel />}
    </DashboardShell>
  );
}
