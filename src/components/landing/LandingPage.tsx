import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Lock,
  Menu,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest, formatShortDate, statusLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  ROLE_META,
  type IdeaSummary,
  type ProjectSummary,
  type Role,
} from '../../shared/types';
import { BrandMark } from '../ui/BrandMark';

interface ShowcaseData {
  stats: {
    totalIdeas: number;
    activeProjects: number;
    launchedProducts: number;
    totalVotes: number;
    totalEvaluations: number;
    activeContributors: number;
  };
  ideas: IdeaSummary[];
  projects: ProjectSummary[];
}

function ImageWithFallback({
  src,
  alt,
  accent,
  label,
}: {
  src?: string;
  alt: string;
  accent: string;
  label: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className="flex aspect-video w-full items-center justify-center bg-[#0D1320]"
        style={{
          backgroundImage: `radial-gradient(circle at 75% 30%, ${accent}22, transparent 60%)`,
        }}
      >
        <div className="text-center">
          <Lock className="mx-auto h-6 w-6 opacity-70" style={{ color: accent }} />
          <p className="mt-2 text-xs text-[#A5B0C0]">{label}</p>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
    />
  );
}

export function LandingPage() {
  const { user, navigate } = useAuth();
  const [showcase, setShowcase] = useState<ShowcaseData | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    apiRequest<ShowcaseData>('/api/public/showcase').then((res) => {
      if (res.ok && res.data.stats) {
        setShowcase({
          stats: res.data.stats,
          ideas: res.data.ideas ?? [],
          projects: res.data.projects ?? [],
        });
      }
    });
  }, []);

  const primaryCtaAction = () => {
    if (user) {
      navigate(ROLE_META[user.role].dashboardPath);
    } else {
      navigate('/auth/member/signin');
    }
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F5F7FA]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#293548]/80 bg-[#090B10]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left"
          >
            <BrandMark size={26} />
            <span className="font-display text-lg font-bold tracking-tight text-[#F5F7FA]">
              IDEORA
            </span>
          </button>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm font-medium text-[#A5B0C0] md:flex"
          >
            <a href="#portals" className="whitespace-nowrap transition-colors hover:text-[#F5F7FA]">
              Portals
            </a>
            <a href="#projects" className="whitespace-nowrap transition-colors hover:text-[#F5F7FA]">
              Projects
            </a>
            <a href="#security" className="whitespace-nowrap transition-colors hover:text-[#F5F7FA]">
              Security
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={primaryCtaAction}
              className="hidden whitespace-nowrap rounded-lg bg-[#FF762E] px-4 py-2 text-sm font-semibold text-[#090B10] transition-colors hover:bg-[#ff8a4d] md:inline-flex"
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="rounded-lg border border-[#293548] p-2 text-[#F5F7FA] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#293548] bg-[#0D1320] px-6 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm text-[#A5B0C0]">
              <a href="#portals" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[#F5F7FA]">
                Portals
              </a>
              <a href="#projects" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[#F5F7FA]">
                Projects
              </a>
              <a href="#security" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-[#F5F7FA]">
                Security
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  primaryCtaAction();
                }}
                className="mt-2 rounded-lg bg-[#FF762E] px-4 py-2.5 text-center text-sm font-semibold text-[#090B10]"
              >
                {user ? 'Open Dashboard' : 'Sign In'}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#293548]">
        <div className="absolute inset-0">
          <img
            src="/src/assets/images/ideora_hero_spatial_1798485682449.jpg"
            alt="Architectural smoked-glass geometric planes with electric orange edges"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-right opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090B10] via-[#090B10]/85 to-[#090B10]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-transparent to-[#090B10]/40" />
        </div>

        <div className="relative mx-auto max-w-7xl px-6 py-24 md:py-32">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl"
          >
            <p className="text-sm font-medium text-[#FF762E]">Tech Dastak Internal Platform</p>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[1.08] tracking-tight text-[#F5F7FA] sm:text-5xl lg:text-6xl">
              From Imagination to Execution.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#A5B0C0] sm:text-lg">
              IDEORA is the enterprise innovation governance platform for software engineering teams—uniting two-stage verified identity, strict four-role access control, peer evaluation, and structured product delivery.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a
                href="#portals"
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF762E] px-6 py-3 text-sm font-semibold text-[#090B10] transition-colors hover:bg-[#ff8a4d]"
              >
                Access Role Portals
                <ArrowRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={() => navigate('/auth/member/signup')}
                className="rounded-lg border border-[#293548] bg-[#111722]/85 px-6 py-3 text-sm font-semibold text-[#F5F7FA] transition-colors hover:border-[#438BFF]"
              >
                Request Member Access
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Full-width 4-Column KPI Strip */}
      <section className="border-b border-[#293548] bg-[#0D1320]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-[#293548] md:grid-cols-4">
          {[
            { label: 'Submitted Proposals', value: showcase?.stats.totalIdeas ?? 0 },
            { label: 'Active Initiatives', value: showcase?.stats.activeProjects ?? 0 },
            { label: 'Launched Products', value: showcase?.stats.launchedProducts ?? 0 },
            { label: 'Technical Evaluations', value: showcase?.stats.totalEvaluations ?? 0 },
          ].map((stat) => (
            <div key={stat.label} className="px-6 py-7">
              <p className="text-xs font-medium text-[#A5B0C0]">{stat.label}</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#F5F7FA] tabular-nums">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Four Separate Authentication Portals */}
      <section id="portals" className="mx-auto max-w-7xl px-6 py-20">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#F5F7FA]">
            Four Dedicated Role Portals
          </h2>
          <p className="mt-3 text-base text-[#A5B0C0]">
            Every role enters through a dedicated interface backed by one centralized authentication engine. Client-side portal selection never assigns privileges; the server resolves roles strictly from verified database records.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {(['ADMIN', 'MEMBER', 'REVIEWER', 'PROJECT_LEAD'] as Role[]).map((role) => {
            const meta = ROLE_META[role];
            return (
              <div
                key={role}
                className="flex flex-col justify-between rounded-xl border border-[#293548] bg-[#111722] p-6 transition-colors hover:border-[#3d4f6a]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs font-semibold tracking-wide"
                      style={{ color: meta.accent }}
                    >
                      {meta.shortLabel} Portal
                    </span>
                    <Shield className="h-4 w-4" style={{ color: meta.accent }} />
                  </div>
                  <h3 className="mt-3 font-display text-lg font-semibold text-[#F5F7FA]">
                    {meta.label}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A5B0C0]">{meta.description}</p>
                </div>

                <div className="mt-6 flex flex-col gap-2.5 border-t border-[#293548] pt-4">
                  <button
                    type="button"
                    onClick={() => navigate(meta.signInPath)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-[#090B10] transition-opacity hover:opacity-90"
                    style={{ backgroundColor: meta.accent }}
                  >
                    Sign In
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {meta.signUpPath ? (
                    <button
                      type="button"
                      onClick={() => navigate(meta.signUpPath!)}
                      className="w-full rounded-lg border border-[#293548] px-4 py-2 text-xs font-medium text-[#A5B0C0] transition-colors hover:border-[#438BFF] hover:text-[#F5F7FA]"
                    >
                      {role === 'MEMBER' ? 'Request Access' : 'Register with Invitation'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('/auth/admin/provision')}
                      className="w-full rounded-lg border border-[#293548] px-4 py-2 text-xs font-medium text-[#A5B0C0] transition-colors hover:border-[#FF762E] hover:text-[#F5F7FA]"
                    >
                      Secure Provisioning
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured Engineering Projects */}
      <section id="projects" className="border-t border-[#293548]">
        <div className="mx-auto max-w-7xl px-6 py-20">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#F5F7FA]">
              Active & Launched Initiatives
            </h2>
            <p className="mt-2 text-base text-[#A5B0C0]">
              Approved proposals converted into governed engineering delivery streams.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/auth/member/signin')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#438BFF] hover:text-[#6aa3ff]"
          >
            Sign in to explore all ideas
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {(showcase?.projects?.length ?? 0) > 0 ? (
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {(showcase?.projects ?? []).map((proj) => (
              <article
                key={proj.id}
                className="group overflow-hidden rounded-xl border border-[#293548] bg-[#111722]"
              >
                <ImageWithFallback
                  src={proj.imageUrl}
                  alt={proj.title}
                  accent="#39D5D6"
                  label={proj.category}
                />
                <div className="p-6">
                  <p className="text-xs text-[#A5B0C0]">
                    {proj.category} · {statusLabel(proj.status)}
                  </p>
                  <h3 className="mt-2 font-display text-lg font-semibold text-[#F5F7FA]">
                    {proj.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#A5B0C0]">
                    {proj.description}
                  </p>
                  <div className="mt-5 flex items-center justify-between border-t border-[#293548] pt-4 text-xs text-[#A5B0C0]">
                    <span>Lead: {proj.projectLeadName}</span>
                    <span className="font-mono text-[#39D5D6] tabular-nums">
                      {proj.completionPercent}% complete
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-10 rounded-xl border border-[#293548] bg-[#111722] px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#F5F7FA]">No active initiatives yet</p>
            <p className="mt-1.5 text-xs text-[#A5B0C0]">
              Approved proposals converted into projects will appear here automatically.
            </p>
          </div>
        )}

        {/* Public Proposals Preview Table */}
        {(showcase?.ideas?.length ?? 0) > 0 && (
          <div className="mt-14 overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <div className="flex items-center justify-between border-b border-[#293548] px-6 py-4">
              <h3 className="font-display text-base font-semibold text-[#F5F7FA]">
                Recent Engineering Proposals
              </h3>
              <span className="text-xs text-[#A5B0C0]">Read-only public overview</span>
            </div>
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-xs font-medium text-[#A5B0C0]">
                <tr>
                  <th className="px-6 py-3">Proposal</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Votes</th>
                  <th className="px-6 py-3 text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {showcase?.ideas.slice(0, 5).map((idea) => (
                  <tr key={idea.id} className="transition-colors hover:bg-[#192333]/50">
                    <td className="px-6 py-3.5 font-medium text-[#F5F7FA]">{idea.title}</td>
                    <td className="px-4 py-3.5 text-[#A5B0C0]">{idea.category}</td>
                    <td className="px-4 py-3.5 text-[#A5B0C0]">{statusLabel(idea.status)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#F5F7FA] tabular-nums">
                      {idea.voteCount}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono text-xs text-[#A5B0C0] tabular-nums">
                      {formatShortDate(idea.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </section>

      {/* Security & Trust Section */}
      <section id="security" className="border-t border-[#293548] bg-[#0D1320]">
        <div className="mx-auto max-w-7xl px-6 py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#F5F7FA]">
              Security Built Into Every Layer
            </h2>
            <p className="mt-3 text-base text-[#A5B0C0]">
              Engineered to enterprise zero-trust standards with verifiable backend controls rather than client-side promises.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                Icon: Lock,
                title: 'Two-Stage Account Activation',
                desc: 'Email ownership verification uses SHA-256 hashed 15-minute tokens. Verified accounts remain inactive until an authorized Administrator approves and assigns a role.',
              },
              {
                Icon: ShieldCheck,
                title: 'Brute-Force & Session Hardening',
                desc: 'Rolling 5-attempt / 60-second protection enforces HTTP 429 across both account identifier and IP. Sessions live server-side in HttpOnly, Secure cookies.',
              },
              {
                Icon: FileSearch,
                title: 'Malware Quarantine Pipeline',
                desc: 'Every upload is isolated, checked against magic bytes and executable headers, scanned for EICAR/threats, and served only via short-lived HMAC-signed URLs.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-[#293548] bg-[#111722] p-6"
              >
                <item.Icon className="h-5 w-5 text-[#FF762E]" />
                <h3 className="mt-4 font-display text-lg font-semibold text-[#F5F7FA]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#A5B0C0]">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-6 border-t border-[#293548] pt-6 text-xs text-[#A5B0C0]">
            {[
              '12–128 char passphrase policy',
              'AES-256-GCM field encryption',
              'RFC 6238 TOTP MFA',
              'Append-only audit logs',
            ].map((item) => (
              <span key={item} className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#39D5D6]" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-[#293548] bg-[#090B10]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-6 py-10 md:flex-row md:items-center">
          <div className="flex items-center gap-3">
            <BrandMark size={22} />
            <span className="font-display text-sm font-semibold text-[#F5F7FA]">IDEORA</span>
            <span className="text-xs text-[#A5B0C0]">· Tech Dastak</span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#A5B0C0]">
            <button type="button" onClick={() => navigate('/auth/admin/signin')} className="hover:text-[#F5F7FA]">
              Admin Portal
            </button>
            <button type="button" onClick={() => navigate('/auth/member/signin')} className="hover:text-[#F5F7FA]">
              Member Portal
            </button>
            <button type="button" onClick={() => navigate('/auth/reviewer/signin')} className="hover:text-[#F5F7FA]">
              Reviewer Portal
            </button>
            <button type="button" onClick={() => navigate('/auth/project-lead/signin')} className="hover:text-[#F5F7FA]">
              Project Lead Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
