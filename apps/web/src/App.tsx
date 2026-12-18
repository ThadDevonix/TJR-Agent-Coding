import MobileTests from './MobileTests';
import masterAgentImage from './assets/master-agent.png';
import { useEffect, useLayoutEffect, useId, useState, useCallback, useRef } from 'react';
import {
  ImagePlus,
  Activity,
  ArrowUpRight,
  Box,
  Check,
  ChevronRight,
  Code2,
  Command,
  Folder,
  GitBranch,
  LayoutDashboard,
  Layers,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  Square,
  Terminal,
  Workflow,
  Zap,
  PanelRightClose,
  Sun,
  Moon,
  History,
  Search,
} from 'lucide-react';
import Editor from './CodeViewer';
import { ReactFlow, Background, Controls, MarkerType } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type {
  ImageAttachment,
  Agent,
  EngineStatus,
  Project,
  Run,
  RunScope,
  Settings,
  StudioEvent,
  Task,
} from '../../../packages/shared/src/types';
import { workflowTemplates } from '../../../packages/shared/src/workflows';
import { sumTokenUsage } from '../../../packages/shared/src/usage';
import { masterConversation } from '../../../packages/shared/src/conversation';
type State = { projects: Project[]; agents: Agent[]; runs: Run[]; settings: Settings };
const navItems = [
  ['Dashboard', LayoutDashboard],
  ['Projects', Folder],
  ['Agent Teams', Layers],
  ['Agent Builder', Box],
  ['Workflows', Workflow],
  ['Task Queue', Activity],
  ['Approval Center', ShieldCheck],
  ['History', History],
  ['Settings', SettingsIcon],
] as const;
async function api<T = any>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api' + url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Studio-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}
function Badge({ status }: { status: string }) {
  return (
    <span className={'badge ' + status}>
      <i />
      {status.replaceAll('_', ' ')}
    </span>
  );
}
function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <Box size={28} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function WorkingTimer({ run }: { run: Run }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const starts = run.tasks.map((task) => Date.parse(task.startedAt ?? '')).filter(Number.isFinite);
  if (!starts.length) return null;
  const seconds = Math.max(0, Math.floor((now - Math.min(...starts)) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const clock = `${hours ? String(hours).padStart(2, '0') + ':' : ''}${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <span className="working-timer" aria-label="เวลาตั้งแต่เริ่มงาน" aria-live="off">
      {clock}
    </span>
  );
}
function MasterFace() {
  return (
    <img
      className="master-humanoid master-face"
      src={masterAgentImage}
      alt="Master Agent ใบหน้า AI โครงข่ายสีฟ้า"
      draggable={false}
    />
  );
}
function AgentNetwork({ agents, run }: { agents: Agent[]; run?: Run }) {
  const gradientPrefix = 'fiber' + useId().replace(/[^a-z0-9]/gi, '');
  // SVG <animate> ignores CSS, so honour the OS reduced-motion setting here.
  const [reduceMotion, setReduceMotion] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    const update = () => setReduceMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const members = agents.filter((agent) => agent.id !== 'master');
  const status = (id: string) => {
    const tasks = run?.tasks.filter((task) => task.agentId === id) ?? [];
    if (tasks.some((task) => task.status === 'working')) return 'working';
    if (tasks.some((task) => task.status === 'failed')) return 'failed';
    if (tasks.length && tasks.every((task) => task.status === 'completed')) return 'completed';
    return tasks.length ? 'queued' : 'idle';
  };
  const label = (agent: Agent) => (
    <div
      className={
        'network-agent network-' +
        status(agent.id) +
        (agent.id === 'master'
          ? ' network-master' +
            (run?.status === 'working' && status('master') !== 'working'
              ? ' network-coordinating'
              : '')
          : '')
      }
      title={agent.name}
    >
      <span className="network-avatar">
        {agent.id === 'master' ? <MasterFace /> : <Box size={18} />}
      </span>
      <span>{agent.name.replace(/ Agent| Developer| Engineer/g, '')}</span>
      <small>
        {!agent.enabled
          ? 'ปิดใช้งาน'
          : (
              {
                working: 'กำลังทำงาน',
                completed: 'เสร็จแล้ว',
                failed: 'ไม่สำเร็จ',
                queued: 'รอทำงาน',
                idle: 'พร้อม',
              } as Record<string, string>
            )[status(agent.id)]}
      </small>
    </div>
  );
  const master = agents.find((agent) => agent.id === 'master');
  const agentName = (id: string) =>
    agents.find((agent) => agent.id === id)?.name.replace(/ Agent| Developer| Engineer/g, '') ?? id;
  const nodes = [
    ...(master
      ? [
          {
            id: master.id,
            position: { x: 600, y: 230 },
            data: { label: label(master) },
            className: 'network-node',
          },
        ]
      : []),
    ...members.map((agent, index) => {
      const angle = (index / Math.max(1, members.length)) * Math.PI * 2 - Math.PI / 2;
      return {
        id: agent.id,
        position: { x: 600 + Math.cos(angle) * 560, y: 230 + Math.sin(angle) * 190 },
        data: { label: label(agent) },
        className: 'network-node',
      };
    }),
  ];
  const dependencies =
    run?.tasks.flatMap((task) =>
      task.dependencies
        .map((id) => {
          const parent = run.tasks.find((candidate) => candidate.id === id);
          return parent && parent.agentId !== task.agentId
            ? { source: parent.agentId, target: task.agentId }
            : null;
        })
        .filter((edge) => edge !== null),
    ) ?? [];
  const assignedTasks =
    run?.mode === 'automatic'
      ? run.tasks.filter(
          (task) =>
            task.status === 'working' &&
            task.dependencies.some((id) =>
              run.tasks.some((parent) => parent.id === id && parent.agentId === 'master'),
            ),
        )
      : [];
  const completionKey = (run?.tasks ?? [])
    .filter((task) => task.status === 'completed')
    .map((task) => task.id)
    .join(',');
  const seenCompletion = useRef({ runId: run?.id, ids: new Set(completionKey.split(',')) });
  const [replyTask, setReplyTask] = useState<Task | undefined>();
  useEffect(() => {
    const completed = (run?.tasks ?? []).filter((task) => task.status === 'completed');
    if (seenCompletion.current.runId !== run?.id) {
      seenCompletion.current = { runId: run?.id, ids: new Set(completed.map((task) => task.id)) };
      setReplyTask(undefined);
      return;
    }
    const reply = completed.find(
      (task) => task.agentId !== 'master' && !seenCompletion.current.ids.has(task.id),
    );
    seenCompletion.current.ids = new Set(completed.map((task) => task.id));
    if (!reply || run?.mode !== 'automatic') return;
    setReplyTask(reply);
  }, [completionKey, run?.id]);
  // Master ↔ Agent messages queue oldest first; each stays until the user closes it.
  const conversation = masterConversation(run);
  const [closedByRun, setClosedByRun] = useState<Record<string, string[]>>({});
  const closed = new Set(run ? (closedByRun[run.id] ?? []) : []);
  const bubble = conversation.find((message) => !closed.has(message.id));
  const bubblePosition = bubble ? conversation.indexOf(bubble) + 1 : 0;
  const closeMessages = (ids: string[]) =>
    run && setClosedByRun((all) => ({ ...all, [run.id]: [...(all[run.id] ?? []), ...ids] }));
  const [bubbleExpanded, setBubbleExpanded] = useState(false);
  useEffect(() => setBubbleExpanded(false), [bubble?.id]);
  const [visitIndex, setVisitIndex] = useState(0);
  useEffect(() => {
    if (assignedTasks.length < 2) return;
    const timer = setInterval(() => setVisitIndex((value) => value + 1), 4500);
    return () => clearInterval(timer);
  }, [assignedTasks.length]);
  const visitingTask = assignedTasks[visitIndex % Math.max(1, assignedTasks.length)];
  const targetNode = nodes.find((node) => node.id === visitingTask?.agentId);
  const masterNode = nodes.find((node) => node.id === 'master');
  if (targetNode && masterNode && !reduceMotion) {
    masterNode.position = {
      x: masterNode.position.x + (targetNode.position.x - masterNode.position.x) * 0.24,
      y: masterNode.position.y + (targetNode.position.y - masterNode.position.y) * 0.24,
    };
  }
  const facingNode = targetNode ?? nodes.find((node) => node.id === replyTask?.agentId);
  const faceRight = facingNode && masterNode && facingNode.position.x > masterNode.position.x;
  const replyNode = nodes.find((node) => node.id === replyTask?.agentId);
  const links = [
    ...(master ? members.map((agent) => ({ source: master.id, target: agent.id })) : []),
    ...dependencies,
  ];
  const uniqueLinks = [
    ...new Map(links.map((edge) => [edge.source + ':' + edge.target, edge])).values(),
  ];
  return (
    <div
      className={
        'agent-network' +
        (faceRight ? ' master-face-right' : ' master-face-left') +
        (visitingTask ? ' master-speaking' : '')
      }
      aria-label="แผนผัง Agent ทั้งทีม"
    >
      <svg viewBox="-10 0 1320 530" role="img" aria-label="Agent และเส้นเชื่อมการทำงาน">
        <defs>
          <filter id={gradientPrefix + 'blur'} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        {uniqueLinks.map((edge, index) => {
          const source = nodes.find((node) => node.id === edge.source);
          const target = nodes.find((node) => node.id === edge.target);
          if (!source || !target) return null;
          // Light flows into every working agent: from Master, and from agents handing work over.
          const active =
            status(edge.target) === 'working' &&
            (edge.source === 'master' || status(edge.source) === 'completed');
          const x1 = source.position.x + 45;
          const y1 = source.position.y + 20;
          const x2 = target.position.x + 45;
          const y2 = target.position.y + 20;
          // Bend each fiber gently sideways so the bundle fans out like optical cable.
          const length = Math.hypot(x2 - x1, y2 - y1) || 1;
          const bend = length * 0.18;
          const nx = -(y2 - y1) / length;
          const ny = (x2 - x1) / length;
          // Cubic fiber: two control points at 1/3 and 2/3 that can ripple in opposite directions.
          const curve = (offset: number, ripple = 0) => {
            const h = ((bend + offset) * 4) / 3;
            const c1x = x1 + (x2 - x1) / 3 + nx * (h + ripple);
            const c1y = y1 + (y2 - y1) / 3 + ny * (h + ripple);
            const c2x = x1 + ((x2 - x1) * 2) / 3 + nx * (h - ripple);
            const c2y = y1 + ((y2 - y1) * 2) / 3 + ny * (h - ripple);
            return `M ${x1} ${y1} C ${c1x} ${c1y} ${c2x} ${c2y} ${x2} ${y2}`;
          };
          // Gentle wave only on links into a working agent; idle links stay still.
          const amplitude = 16;
          const duration = 3.2 + (index % 5) * 0.35 + 's';
          const phase = -(index * 0.45) + 's';
          const wave = (offset: number) =>
            reduceMotion || !active ? null : (
              <animate
                attributeName="d"
                dur={duration}
                begin={phase}
                repeatCount="indefinite"
                calcMode="spline"
                keyTimes="0;0.5;1"
                keySplines="0.45 0 0.55 1;0.45 0 0.55 1"
                values={[
                  curve(offset, amplitude),
                  curve(offset, -amplitude),
                  curve(offset, amplitude),
                ].join(';')}
              />
            );
          const key = edge.source + ':' + edge.target;
          const gradient = gradientPrefix + key.replace(/[^a-z0-9]/gi, '-');
          return (
            <g
              key={key}
              className={
                'network-link' +
                (active ? ' network-link-active' : '') +
                (active && edge.source === 'master' ? ' master-dispatch' : '')
              }
            >
              <defs>
                <linearGradient
                  id={gradient}
                  gradientUnits="userSpaceOnUse"
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                >
                  <stop offset="0%" stopColor="#54d8fa" />
                  <stop offset="55%" stopColor="#6f8cff" />
                  <stop offset="100%" stopColor="#b77bff" />
                </linearGradient>
              </defs>
              <path className="fiber-base" d={curve(0)} stroke={`url(#${gradient})`}>
                {wave(0)}
              </path>
              {active && (
                <>
                  <path
                    className="fiber-glow"
                    d={curve(0)}
                    stroke={`url(#${gradient})`}
                    filter={`url(#${gradientPrefix}blur)`}
                  >
                    {wave(0)}
                  </path>
                  <path className="fiber-strand" d={curve(-10)} stroke={`url(#${gradient})`}>
                    {wave(-10)}
                  </path>
                  <path className="fiber-strand" d={curve(10)} stroke={`url(#${gradient})`}>
                    {wave(10)}
                  </path>
                  <path className="fiber-pulse" d={curve(0)}>
                    {wave(0)}
                  </path>
                  <path className="fiber-pulse fiber-pulse-late" d={curve(-10)}>
                    {wave(-10)}
                  </path>
                  <path className="fiber-pulse fiber-pulse-later" d={curve(10)}>
                    {wave(10)}
                  </path>
                </>
              )}
            </g>
          );
        })}
        {replyNode && masterNode && !reduceMotion && (
          <circle r="4" fill="#b4e57a" className="reply-light">
            <animateMotion
              dur="1s"
              repeatCount="3"
              path={`M${replyNode.position.x + 45},${replyNode.position.y + 20} L${masterNode.position.x + 45},${masterNode.position.y + 20}`}
            />
          </circle>
        )}
        {nodes.map((node) => (
          <foreignObject
            key={node.id}
            x={node.position.x - (node.id === 'master' ? 25 : 0)}
            y={node.position.y - (node.id === 'master' ? 40 : 0)}
            width={node.id === 'master' ? 140 : 90}
            height={node.id === 'master' ? 160 : 80}
          >
            {node.data.label}
          </foreignObject>
        ))}
        {bubble && masterNode && (
          <foreignObject
            className="master-bubble-anchor"
            x={masterNode.position.x + 45 - 230}
            y={4}
            width={460}
            height={Math.max(120, masterNode.position.y - 44)}
          >
            <div className="master-bubble-wrap">
              <div
                className={
                  'master-bubble' +
                  (bubble.direction === 'to-master' ? ' from-agent' : '') +
                  (bubble.failed ? ' failed' : '') +
                  (bubbleExpanded ? ' expanded' : '')
                }
                role="status"
              >
                <div className="master-bubble-head">
                  <span>
                    {bubble.direction === 'to-agent' ? (
                      <>
                        Master → <strong>{agentName(bubble.agentId)}</strong>
                      </>
                    ) : (
                      <>
                        <strong>{agentName(bubble.agentId)}</strong> → Master
                        {bubble.failed ? ' (ไม่สำเร็จ)' : ''}
                      </>
                    )}
                  </span>
                  <small>
                    {bubblePosition}/{conversation.length} ·{' '}
                    {new Date(bubble.at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                  <button
                    type="button"
                    aria-label="ปิดข้อความนี้ แล้วแสดงข้อความถัดไป"
                    onClick={() => closeMessages([bubble.id])}
                  >
                    ×
                  </button>
                </div>
                {bubbleExpanded ? (
                  <div className="master-bubble-full">{bubble.text}</div>
                ) : (
                  <button
                    type="button"
                    className="master-bubble-preview"
                    onClick={() => setBubbleExpanded(true)}
                  >
                    {(bubble.direction === 'to-agent' ? bubble.title : bubble.text).slice(0, 160)}
                    <em>คลิกเพื่ออ่านทั้งหมด</em>
                  </button>
                )}
                {conversation.length - bubblePosition > 0 && (
                  <button
                    type="button"
                    className="master-bubble-skip"
                    onClick={() => closeMessages(conversation.map((message) => message.id))}
                  >
                    อีก {conversation.length - bubblePosition} ข้อความ · ข้ามทั้งหมด
                  </button>
                )}
              </div>
            </div>
          </foreignObject>
        )}
      </svg>
    </div>
  );
}
export default function App() {
  const [data, setData] = useState<State>();
  const [engine, setEngine] = useState<EngineStatus>();
  const [engineId, setEngineId] = useState<'codex' | 'claude'>(() => {
    try {
      return localStorage.getItem('tjr.engine') === 'claude' ? 'claude' : 'codex';
    } catch {
      return 'codex';
    }
  });
  const engineName = engineId === 'claude' ? 'Claude' : 'GPT';
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [reachable, setReachable] = useState(true);
  const [offline, setOffline] = useState(false);
  const [nav, setNav] = useState('Dashboard');
  // Remember the selected project and an unsent prompt across page reloads (per browser).
  const remembered = (key: string) => {
    try {
      return localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  };
  const [projectId, setProjectId] = useState(() => remembered('tjr.projectId'));
  const [runId, setRunId] = useState('');
  const [handoffRunId, setHandoffRunId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [agentId, setAgentId] = useState('master');
  const [tab, setTab] = useState('Activity');
  const [bottom, setBottom] = useState('Execution logs');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [localPath, setLocalPath] = useState('');
  const [createNew, setCreateNew] = useState(true);
  const [prompt, setPrompt] = useState(() => remembered('tjr.promptDraft'));
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [imageError, setImageError] = useState('');
  const [loadingImages, setLoadingImages] = useState(false);
  async function attachImages(files: File[]) {
    setImageError('');
    if (files.length + images.length > 3) {
      setImageError('แนบได้สูงสุด 3 รูป');
      return;
    }
    setLoadingImages(true);
    try {
      const next = await Promise.all(
        files.map(async (file) => {
          if (
            !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
            file.size > 5 * 1024 * 1024
          )
            throw new Error('รองรับ PNG, JPEG, WebP ขนาดไม่เกิน 5 MB ต่อรูป');
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('อ่านรูปไม่สำเร็จ'));
            reader.readAsDataURL(file);
          });
          return { name: file.name.slice(0, 200), dataUrl };
        }),
      );
      setImages((current) => [...current, ...next].slice(0, 3));
    } catch (error) {
      setImageError((error as Error).message);
    } finally {
      setLoadingImages(false);
    }
  }
  const [permission, setPermission] = useState<'read-only' | 'workspace-write'>('read-only');
  const stored = (key: string) => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  };
  const [qaReview, setQaReview] = useState(() => stored('tjr.qaReview'));
  const [lightModel, setLightModel] = useState(() => stored('tjr.lightModel'));
  useEffect(() => {
    try {
      localStorage.setItem('tjr.qaReview', qaReview ? '1' : '0');
      localStorage.setItem('tjr.lightModel', lightModel ? '1' : '0');
    } catch {}
  }, [qaReview, lightModel]);
  const [manual, setManual] = useState<string[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [filename, setFilename] = useState('');
  const [source, setSource] = useState('');
  const [git, setGit] = useState<any>();
  const [query, setQuery] = useState('');
  const [showInspector, setShowInspector] = useState(true);
  const [theme, setTheme] = useState(localStorage.getItem('tjr-theme') || 'dark');
  const [replay, setReplay] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [memory, setMemory] = useState('');
  const [layout, setLayout] = useState(() =>
    JSON.parse(localStorage.getItem('tjr-layout') || '{"inspector":300,"bottom":235}'),
  );
  const eventIds = useRef(new Set<number>());
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useCallback(async () => {
    try {
      setData(await api<State>('/state'));
      setReachable(true);
    } catch (e) {
      // Network failures (or a proxy error page) mean the server is down: show the banner
      // instead of repeating the same error every poll.
      if (e instanceof TypeError || e instanceof SyntaxError) setReachable(false);
      else setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('tjr.engine', engineId);
    } catch {}
    setEngine(undefined);
    let current = true;
    api<EngineStatus>('/engine?engine=' + engineId)
      .then((status) => current && setEngine(status))
      .catch((e) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [engineId]);
  useEffect(() => {
    void refresh();
    const stream = new EventSource('/api/events/stream');
    stream.onopen = () => setConnected(true);
    stream.onerror = () => setConnected(false);
    stream.onmessage = (e) => {
      const event = JSON.parse(e.data) as StudioEvent;
      if (eventIds.current.has(event.seq)) return;
      eventIds.current.add(event.seq);
      setEvents((old) => [...old, event].slice(-10000));
      if (!refreshTimer.current)
        refreshTimer.current = setTimeout(() => {
          refreshTimer.current = undefined;
          void refresh();
        }, 150);
    };
    const poll = setInterval(() => void refresh(), 5000);
    return () => {
      stream.close();
      clearInterval(poll);
      clearTimeout(refreshTimer.current);
    };
  }, [refresh]);
  useEffect(() => {
    try {
      localStorage.setItem('tjr.projectId', projectId);
      localStorage.setItem('tjr.promptDraft', prompt);
    } catch {}
  }, [projectId, prompt]);
  // Browser storage is scoped to the URL origin (localhost and LAN IP differ).
  // Restore from server history when this browser/origin has no valid selection.
  const restoredProjectChecked = useRef(false);
  useEffect(() => {
    if (!data || restoredProjectChecked.current) return;
    restoredProjectChecked.current = true;
    if (projectId && data.projects.some((p) => p.id === projectId && !p.archived)) return;
    const active = data.projects.filter((p) => !p.archived);
    const latest = [...data.runs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .find((run) => active.some((p) => p.id === run.projectId));
    setProjectId(latest?.projectId ?? (active.length === 1 ? active[0].id : ''));
  }, [data, projectId]);
  // Brief reconnects are normal; only warn when the server stays unreachable.
  useEffect(() => {
    const down = !connected || !reachable;
    if (!down) {
      setOffline(false);
      return;
    }
    const timer = setTimeout(() => setOffline(true), 3000);
    return () => clearTimeout(timer);
  }, [connected, reachable]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('tjr-theme', theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('tjr-layout', JSON.stringify(layout));
  }, [layout]);
  const project = data?.projects.find((p) => p.id === projectId);
  const run = data?.runs.find((r) => r.id === runId);
  const visibleRun =
    data?.runs.find((r) => r.id === runId && r.projectId === projectId) ??
    data?.runs
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const liveActivity = events
    .filter(
      (event) =>
        event.runId === visibleRun?.id &&
        [
          'command.started',
          'command.output',
          'command.completed',
          'agent.output',
          'runtime.stderr',
          'runtime.error',
          'tool.started',
          'tool.completed',
          'file.created',
          'file.modified',
          'file.deleted',
          'task.started',
          'task.completed',
          'task.failed',
        ].includes(event.type),
    )
    .slice(-80);
  const liveFeed = useRef<HTMLDivElement>(null);
  const [followActivity, setFollowActivity] = useState(true);
  useEffect(() => {
    setFollowActivity(true);
  }, [visibleRun?.id]);
  useLayoutEffect(() => {
    if (followActivity && liveFeed.current)
      liveFeed.current.scrollTop = liveFeed.current.scrollHeight;
  }, [liveActivity.at(-1)?.seq, visibleRun?.id, followActivity, nav]);
  const task = run?.tasks.find((t) => t.id === taskId);
  const selectedAgent = data?.agents.find((a) => a.id === (task?.agentId || agentId));
  const tasks = data?.runs.flatMap((r) => r.tasks) ?? [];
  const projectRuns = data?.runs.filter((r) => !projectId || r.projectId === projectId) ?? [];
  const runEvents = events.filter(
    (e) => (!projectId || e.projectId === projectId) && (!runId || e.runId === runId),
  );
  const visibleEvents = replay ? runEvents.slice(0, replayIndex + 1) : runEvents;
  const runTokens = runTokenTotals(runEvents);
  const selectedEvents = visibleEvents.filter((e) =>
    taskId ? e.taskId === taskId : e.agentId === agentId,
  );
  const approvals = data?.runs.filter((r) => r.status === 'waiting_approval') ?? [];
  useEffect(() => {
    setRunId('');
    setTaskId('');
    setFilename('');
    setSource('');
    setFiles([]);
    setGit(undefined);
    setMemory(project?.memory || '');
    if (projectId) {
      api('/projects/' + projectId + '/files')
        .then((r) => setFiles(r.files))
        .catch((e) => setError(e.message));
      api('/projects/' + projectId + '/git')
        .then(setGit)
        .catch((e) => setError(e.message));
    }
  }, [projectId]);
  useEffect(() => {
    const first = data?.runs.find((r) => r.id === runId)?.tasks[0];
    setTaskId(first?.id || '');
    if (first) setAgentId(first.agentId);
    setReplayIndex(0);
    setPlaying(false);
    if (runId) void loadHistory(runId);
  }, [runId]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () =>
        setReplayIndex((i) => {
          if (i >= runEvents.length - 1) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        }),
      1000 / speed,
    );
    return () => clearInterval(timer);
  }, [playing, speed, runEvents.length]);
  async function loadHistory(id: string) {
    try {
      let cursor = 0;
      let batch: StudioEvent[];
      const all: StudioEvent[] = [];
      do {
        const result = await api('/events?runId=' + id + '&after=' + cursor);
        batch = result.events;
        all.push(...batch);
        cursor = batch.at(-1)?.seq ?? cursor;
      } while (batch.length === 1000);
      setEvents((old) => {
        const map = new Map([...old, ...all].map((e) => [e.seq, e]));
        return [...map.values()].sort((a, b) => a.seq - b.seq);
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function act(fn: () => Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function selectRun(r: Run) {
    setProjectId(r.projectId);
    setTimeout(() => setRunId(r.id), 0);
  }
  function selectTask(t: Task) {
    setTaskId(t.id);
    setAgentId(t.agentId);
    setShowInspector(true);
  }
  async function openFile(file: string) {
    setFilename(file);
    try {
      const result = await api('/projects/' + projectId + '/file?path=' + encodeURIComponent(file));
      setSource(result.content);
      setTab('Source');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function resize(kind: 'inspector' | 'bottom', start: React.PointerEvent) {
    start.preventDefault();
    const origin = kind === 'inspector' ? start.clientX : start.clientY;
    const initial = layout[kind];
    const move = (e: PointerEvent) =>
      setLayout((old: typeof layout) => ({
        ...old,
        [kind]: Math.max(
          kind === 'inspector' ? 240 : 100,
          Math.min(
            kind === 'inspector' ? 550 : 500,
            initial + origin - (kind === 'inspector' ? e.clientX : e.clientY),
          ),
        ),
      }));
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }
  const working = tasks.filter((t) => t.status === 'working').length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" onClick={() => setNav('Dashboard')}>
          <span className="brand-icon">
            <Command size={20} />
          </span>
          <div>
            TJR <b>Agent Studio</b>
            <small>YOUR AI DEVELOPMENT TEAM</small>
          </div>
        </a>
        <div className="workspace-label">
          WORKSPACE <span>LOCAL</span>
        </div>
        <nav>
          {navItems.map(([label, Icon]) => (
            <button
              key={label}
              className={nav === label ? 'active' : ''}
              onClick={() => setNav(label)}
            >
              <Icon size={17} />
              {label}
              {label === 'Approval Center' && approvals.length > 0 && <em>{approvals.length}</em>}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="engine-label">
            <i className={engine?.authenticated ? 'online' : 'offline'} />
            {engineId === 'claude' ? 'Claude Code' : 'Codex'} Runtime{' '}
            <span>{engine?.authenticated ? 'Connected' : 'Disconnected'}</span>
          </div>
          <small>
            {engineId === 'claude' ? 'Claude account' : 'ChatGPT account'} · No API key required
          </small>
          <button className="ghost" onClick={() => setNav('Settings')}>
            <SettingsIcon size={15} /> Connection settings <ArrowUpRight size={13} />
          </button>
          <div className="local-user">
            <div className="avatar">T</div>
            <div>
              Personal workspace<small>Local-first · Private by default</small>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />
            <strong>{nav}</strong>
          </div>
          <div className="header-right">
            <span className="live">
              <i className={connected ? 'online' : 'offline'} />
              {connected ? 'Live event stream' : 'Reconnecting'}
            </span>
            <button
              className="icon"
              aria-label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button className="primary" onClick={() => setShowCreate(true)}>
              <Plus size={15} /> New project
            </button>
          </div>
        </header>
        {offline && (
          <div className="server-offline" role="alert">
            <strong>เชื่อมต่อ server ไม่ได้</strong>
            <span>
              หน้านี้จะไม่อัปเดตจนกว่าจะต่อได้ · กำลังลองเชื่อมต่อใหม่อัตโนมัติ · ข้อมูลงานไม่หาย ถ้าไม่กลับมาให้รัน{' '}
              <code>npm start</code>
            </span>
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            <button onClick={() => setError('')}>Dismiss</button>
          </div>
        )}
        <div className="page-heading">
          <div>
            <div className="eyebrow">CONTROL CENTER</div>
            <h1>{nav === 'Dashboard' ? 'Your development workspace' : nav}</h1>
            <p>
              {nav === 'Dashboard'
                ? 'Build, orchestrate, and observe your AI team. All in one place.'
                : 'Real projects. Real execution. You stay in control.'}
            </p>
          </div>
          <button
            className="secondary"
            onClick={() =>
              void act(async () => {
                await refresh();
                setEngine(await api('/engine?engine=' + engineId));
              })
            }
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        {!data ? (
          <Empty title="Connecting to local server">Start the backend with npm run dev.</Empty>
        ) : (
          <>
            {['Dashboard', 'Agent Teams', 'Workflows'].includes(nav) && (
              <section className="project-target" aria-labelledby="project-target-title">
                <div className="project-target-heading">
                  <div className="project-target-title">
                    <span className="step-number">1</span>
                    <div>
                      <h2 id="project-target-title">เลือกโปรเจกต์แล้วสั่งงาน</h2>
                      <p>เลือกโฟลเดอร์จาก Mac แล้วเริ่มสั่งงานได้เลย</p>
                    </div>
                  </div>
                </div>
                <div className="project-target-details" id="project-target-path">
                  {project ? (
                    <>
                      <span className="target-ready">
                        <i className="online" /> โปรเจกต์ที่เลือก: <strong>{project.name}</strong>
                      </span>
                      <code title={project.path}>{project.path}</code>
                    </>
                  ) : (
                    <p>ยังไม่ได้เลือกโปรเจกต์ กด “เลือกโปรเจกต์” เพื่อเลือกโฟลเดอร์ในเครื่อง</p>
                  )}
                </div>
                <div className="command-workspace">
                  <form
                    className="command-center"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (loadingImages) return;
                      void act(async () => {
                        const created = await api<Run>('/runs', 'POST', {
                          projectId,
                          prompt,
                          images,
                          permission,
                          agentIds: manual,
                          engine: engineId,
                          qaReview: permission === 'workspace-write' && qaReview,
                          lightModel: permission === 'read-only' && lightModel,
                        });
                        setRunId(created.id);
                        setHandoffRunId(created.id);
                        setPrompt('');
                        setImages([]);
                        setNav('Dashboard');
                      });
                    }}
                  >
                    {project?.focus && (
                      <div className="focus-chip" title={project.focus.areas.join(', ')}>
                        <span>กำลังคุยเรื่อง:</span>
                        <strong>{project.focus.feature}</strong>
                        {project.focus.areas.length > 0 && (
                          <small>{project.focus.areas.slice(0, 3).join(' · ')}</small>
                        )}
                        <button
                          type="button"
                          aria-label="ล้างหัวข้อที่กำลังคุย"
                          title="ล้างหัวข้อ เพื่อเริ่มเรื่องใหม่"
                          onClick={() =>
                            void act(() => api('/projects/' + project.id, 'PATCH', { focus: null }))
                          }
                        >
                          ×
                        </button>
                      </div>
                    )}
                    <div className="command-label">
                      <Command size={17} /> พิมพ์คำสั่งให้ Agent
                      <label className="engine-select" data-engine={engineId}>
                        <span className="engine-mark" aria-hidden="true">
                          {engineId === 'claude' ? '✳' : '◎'}
                        </span>
                        <select
                          aria-label="เลือก AI"
                          value={engineId}
                          disabled={busy}
                          onChange={(e) => setEngineId(e.target.value as 'codex' | 'claude')}
                        >
                          <option value="codex">GPT (Codex)</option>
                          <option value="claude">Claude</option>
                        </select>
                        <i className={engine?.authenticated ? 'online' : 'offline'} />
                      </label>
                      <button
                        type="button"
                        className="primary select-project-button"
                        aria-label="Select project"
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            const result = await api<{ cancelled: boolean; project?: Project }>(
                              '/projects/open',
                              'POST',
                              {},
                            );
                            if (!result.cancelled && result.project) {
                              setProjectId(result.project.id);
                              setNav('Dashboard');
                            }
                          })
                        }
                      >
                        <Folder size={14} />
                        {busy ? 'กำลังเลือก…' : 'เลือกโปรเจกต์'}
                      </button>
                    </div>
                    <div className="command-target">
                      <Folder size={14} />
                      <span>
                        {project ? (
                          <>
                            สั่งงานในโปรเจกต์: <strong>{project.name}</strong>
                          </>
                        ) : (
                          'ยังไม่ได้เลือกโปรเจกต์'
                        )}
                      </span>
                    </div>
                    <textarea
                      onDragOver={(e) => {
                        e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (!loadingImages) void attachImages(Array.from(e.dataTransfer.files));
                      }}
                      aria-label="Task prompt"
                      placeholder="เช่น อ่านโค้ดโปรเจกต์นี้แล้วสรุปโครงสร้างให้ฟัง ยังไม่ต้องแก้ไขไฟล์"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      required
                      maxLength={10000}
                    />
                    <div className="image-attachments">
                      <label>
                        <ImagePlus size={20} /> แนบรูป
                        <input
                          aria-label="แนบรูปตัวอย่าง"
                          className="attachment-input"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          multiple
                          disabled={loadingImages}
                          onChange={(e) => {
                            void attachImages(Array.from(e.target.files ?? []));
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {loadingImages && <p role="status">กำลังอ่านรูป…</p>}
                      {imageError && <p role="alert">{imageError}</p>}
                      {images.map((image, index) => (
                        <div key={index}>
                          <img
                            src={image.dataUrl}
                            alt={image.name}
                            style={{ maxWidth: 160, maxHeight: 100 }}
                          />
                          <span>{image.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setImages((current) => current.filter((_, i) => i !== index))
                            }
                          >
                            ลบรูป
                          </button>
                        </div>
                      ))}
                    </div>
                    <fieldset className="work-modes">
                      <legend>ต้องการให้ Agent ทำอะไร?</legend>
                      <label
                        className={'work-mode ' + (permission === 'read-only' ? 'chosen' : '')}
                      >
                        <input
                          type="radio"
                          name="work-mode"
                          aria-label="อ่านโค้ดก่อน"
                          checked={permission === 'read-only'}
                          onChange={() => setPermission('read-only')}
                        />
                        <span>
                          <strong>อ่านอย่างเดียว</strong>
                          <small>วิเคราะห์และตอบคำถาม ไม่แก้ไฟล์</small>
                        </span>
                      </label>
                      <label
                        className={
                          'work-mode ' + (permission === 'workspace-write' ? 'chosen' : '')
                        }
                      >
                        <input
                          type="radio"
                          name="work-mode"
                          aria-label="เริ่มพัฒนา"
                          checked={permission === 'workspace-write'}
                          onChange={() => setPermission('workspace-write')}
                        />
                        <span>
                          <strong>ให้ทำ</strong>
                          <small>เขียนและแก้โค้ด หลังคุณอนุมัติ</small>
                        </span>
                      </label>
                    </fieldset>
                    {permission === 'workspace-write' ? (
                      <label className="run-option">
                        <input
                          type="checkbox"
                          checked={qaReview}
                          onChange={(e) => setQaReview(e.target.checked)}
                        />
                        <span>
                          ให้ QA ตรวจซ้ำ <small>เรียก AI เพิ่ม 1 ครั้งหลังแก้โค้ดเสร็จ</small>
                        </span>
                      </label>
                    ) : (
                      <label className="run-option">
                        <input
                          type="checkbox"
                          checked={lightModel}
                          disabled={engineId !== 'claude'}
                          onChange={(e) => setLightModel(e.target.checked)}
                        />
                        <span>
                          ตอบเร็วด้วยรุ่นเล็ก{' '}
                          <small>
                            {engineId === 'claude'
                              ? 'Claude Haiku · เร็วและประหยัดโควตา'
                              : 'GPT ยังไม่ได้ตั้งรุ่นเล็ก (CODEX_LIGHT_MODEL)'}
                          </small>
                        </span>
                      </label>
                    )}
                    <div className="start-work">
                      <small>
                        ระบบเลือกทีมให้{manual.length ? ' (เลือก Agent เองในขั้นสูง)' : 'อัตโนมัติ'} ·
                        ตรวจและอนุมัติก่อนเริ่มงาน
                      </small>
                      <div className="work-action-buttons">
                        <button
                          className="primary"
                          disabled={busy || loadingImages || !projectId || !prompt.trim()}
                          type="submit"
                        >
                          เริ่มงาน <ArrowUpRight size={15} />
                        </button>
                        {visibleRun?.status === 'waiting_approval' && (
                          <span
                            className={
                              'approval-handoff' +
                              (handoffRunId === visibleRun.id ? ' handoff-animate' : '')
                            }
                            key={visibleRun.id}
                          >
                            <span className="handoff-trail" aria-hidden="true">
                              <span />
                              <ChevronRight size={14} />
                            </span>
                            <button
                              className="primary approve-work-button"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void act(() =>
                                  api('/runs/' + visibleRun.id + '/approval', 'POST', {
                                    approved: true,
                                    grantWorkspaceWrite:
                                      visibleRun.permission === 'workspace-write',
                                  }),
                                )
                              }
                            >
                              อนุมัติและเริ่มงาน
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                    <small>
                      Approval required before execution ·{' '}
                      {engine?.authenticated
                        ? engineName + ' connected'
                        : engineName + ' disconnected — run will report connection errors'}
                    </small>
                  </form>
                  <div className="mobile-tests-panel">
                    <MobileTests
                      key={projectId}
                      projectId={projectId}
                      onAttach={(image) => {
                        if (images.length >= 3) throw new Error('แนบภาพได้สูงสุด 3 รูป ลบภาพเดิมก่อน');
                        setImages((current) => [...current, image]);
                      }}
                    />
                  </div>
                  {visibleRun && (
                    <section
                      className={
                        'command-feedback' +
                        (visibleRun.status === 'working' ? ' agent-active' : '')
                      }
                      aria-label="สถานะและผลลัพธ์งาน"
                    >
                      <div className="agent-run-status" role="status" aria-live="polite">
                        <h3>
                          {(
                            {
                              waiting_approval: 'รับคำสั่งแล้ว · รอคุณอนุมัติ',
                              queued: 'เข้าคิวแล้ว · รอเริ่มทำงาน',
                              working: 'กำลังทำงาน…',
                              completed: 'เสร็จแล้ว',
                              failed: 'งานไม่สำเร็จ',
                              cancelled: 'ยกเลิกแล้ว',
                              blocked: 'งานติดขัด',
                              idle: 'พร้อมทำงาน',
                            } as Record<string, string>
                          )[visibleRun.status] ?? visibleRun.status}
                        </h3>
                        <p>{visibleRun.prompt}</p>
                        {!connected && <p>การเชื่อมต่อสถานะขาดหาย ข้อมูลอาจยังไม่อัปเดต</p>}
                      </div>
                      {visibleRun.status === 'waiting_approval' && (
                        <div className="pending-run-info">
                          <p>
                            {visibleRun.permission === 'workspace-write'
                              ? 'อนุมัติเพื่อให้ Agent เริ่มพัฒนาและแก้ไฟล์ในโปรเจกต์นี้'
                              : 'อนุมัติเพื่อให้ Agent อ่านและวิเคราะห์โปรเจกต์นี้'}
                          </p>
                          <p className="run-plan-preview">
                            {visibleRun.mode === 'automatic' ? (
                              <>
                                จะใช้: <strong>Master</strong> วางแผนและเลือกทีมก่อน
                                {visibleRun.qaReview ? ' · ปิดท้ายด้วย QA ตรวจซ้ำ' : ''} · AI{' '}
                                {visibleRun.engine === 'claude' ? 'Claude' : 'GPT'}
                              </>
                            ) : (
                              <>
                                จะใช้:{' '}
                                <strong>
                                  {visibleRun.tasks
                                    .map(
                                      (task) =>
                                        data.agents.find((agent) => agent.id === task.agentId)
                                          ?.name ?? task.agentId,
                                    )
                                    .join(' → ')}
                                </strong>{' '}
                                · เรียก AI {visibleRun.tasks.length} ครั้ง · AI{' '}
                                {visibleRun.engine === 'claude' ? 'Claude' : 'GPT'}
                                {visibleRun.lightModel ? ' รุ่นเล็ก' : ''}
                              </>
                            )}
                          </p>
                        </div>
                      )}
                      {visibleRun.scope && <ScopeCard scope={visibleRun.scope} />}
                      <div className="agent-live-heading">
                        <h3>
                          Agent · การทำงานสด · {visibleRun.engine === 'claude' ? 'Claude' : 'GPT'}
                        </h3>
                        <TokenCount events={events.filter((e) => e.runId === visibleRun.id)} />
                        <QuotaLeft events={events} engine="codex" />
                        <QuotaLeft events={events} engine="claude" />
                      </div>
                      <AgentNetwork agents={data.agents} run={visibleRun} />
                    </section>
                  )}
                  {visibleRun && (
                    <section className="agent-activity" aria-label="กิจกรรมและรายละเอียดงาน">
                      <div className="activity-toolbar">
                        <button
                          type="button"
                          className="secondary live-follow-button"
                          onClick={() => setFollowActivity((current) => !current)}
                        >
                          {followActivity ? 'หยุดเลื่อนชั่วคราว' : 'ติดตามข้อความล่าสุด'}
                        </button>
                        {visibleRun.status === 'working' && (
                          <span className="agent-working-badge" role="status">
                            กำลังทำงาน
                            <span className="working-dots" aria-hidden="true">
                              <i>.</i>
                              <i>.</i>
                              <i>.</i>
                            </span>
                            <WorkingTimer run={visibleRun} />
                          </span>
                        )}
                      </div>
                      <div
                        className="agent-live-feed"
                        ref={liveFeed}
                        role="log"
                        aria-label="กิจกรรม Agent แบบเรียลไทม์"
                      >
                        {!liveActivity.length && (
                          <p>
                            {visibleRun.status === 'working'
                              ? 'กำลังรอข้อความหรือคำสั่งจาก Engine…'
                              : 'กิจกรรมจะแสดงเมื่อ Agent เริ่มทำงาน'}
                          </p>
                        )}
                        {liveActivity.map((event) => (
                          <div className="live-event" data-event-type={event.type} key={event.id}>
                            <div>
                              <time>{new Date(event.timestamp).toLocaleTimeString('th-TH')}</time> ·{' '}
                              <strong>
                                {data.agents.find((agent) => agent.id === event.agentId)?.name ??
                                  event.agentId ??
                                  'Agent'}
                              </strong>{' '}
                            </div>
                            <pre>
                              {[
                                event.payload.command,
                                event.payload.output,
                                event.payload.text,
                                event.payload.message,
                                event.payload.path,
                                event.payload.title,
                              ]
                                .filter((value) => typeof value === 'string' && value)
                                .join('\n') ||
                                (event.payload.item
                                  ? JSON.stringify(event.payload.item, null, 2)
                                  : event.type)}
                            </pre>
                          </div>
                        ))}
                      </div>
                      <details className="network-task-details">
                        <summary>รายละเอียดงาน</summary>
                        <h3>รายละเอียดงาน</h3>
                        {visibleRun.tasks.map((task) => (
                          <article
                            className="agent-task-card"
                            key={task.id}
                            data-status={task.status}
                          >
                            <strong>
                              {data.agents.find((agent) => agent.id === task.agentId)?.name ??
                                task.agentId}{' '}
                              · {task.title}
                            </strong>
                            <p>
                              {(
                                {
                                  queued: 'รอทำงาน',
                                  working: 'กำลังทำงาน',
                                  completed: 'เสร็จแล้ว',
                                  failed: 'ไม่สำเร็จ',
                                  blocked: 'ติดขัดจากงานก่อนหน้า',
                                  cancelled: 'ยกเลิกแล้ว',
                                } as Record<string, string>
                              )[task.status] ?? task.status}
                            </p>
                            {task.error && <p role="alert">{task.error}</p>}
                            {task.output && (
                              <details>
                                <summary>ดูผลการทำงาน</summary>
                                <pre>{task.output}</pre>
                              </details>
                            )}
                          </article>
                        ))}
                      </details>
                    </section>
                  )}
                  {visibleRun ? (
                    <section className="agent-answer" aria-label="คำตอบจากคำสั่ง">
                      <h3>ผลจากคำสั่งของคุณ</h3>
                      {visibleRun.status === 'completed' ? (
                        visibleRun.tasks
                          .filter(
                            (task) =>
                              task.output &&
                              !(visibleRun.mode === 'automatic' && task.agentId === 'master'),
                          )
                          .map((task) => (
                            <div key={task.id}>
                              <strong>
                                {data.agents.find((agent) => agent.id === task.agentId)?.name ??
                                  task.agentId}
                              </strong>
                              <pre>{task.output}</pre>
                            </div>
                          ))
                      ) : (
                        <p>
                          {visibleRun.status === 'failed'
                            ? 'ยังทำคำสั่งไม่สำเร็จ ดูสาเหตุในรายละเอียดฝั่ง Agent'
                            : visibleRun.status === 'cancelled'
                              ? 'งานถูกยกเลิก ผลที่ทำไว้ดูได้ในรายละเอียดฝั่ง Agent'
                              : 'เมื่อ Agent ทำงานเสร็จ คำตอบจะแสดงที่นี่'}
                        </p>
                      )}
                    </section>
                  ) : (
                    <section className="agent-answer">
                      <h3>ผลจากคำสั่งของคุณ</h3>
                      <p>พิมพ์คำสั่งเพื่อเริ่มต้น คำตอบจะแสดงที่นี่</p>
                    </section>
                  )}
                  {!visibleRun && (
                    <aside className="command-feedback agent-idle">
                      <h3>Agent</h3>
                      <AgentNetwork agents={data.agents} />
                      <p>ยังไม่มีงาน เมื่อส่งคำสั่งแล้วจะแสดงรายละเอียดการทำงานที่นี่</p>
                    </aside>
                  )}
                </div>
              </section>
            )}
            {nav === 'Settings' ? (
              <section className="settings-grid">
                <article className="card">
                  <h2>
                    <Zap size={18} /> AI engine
                  </h2>
                  <Badge status={engine?.authenticated ? 'completed' : 'blocked'} />
                  <h3>
                    {engineId === 'claude' ? 'Claude Code CLI / Claude' : 'Codex CLI / ChatGPT'}
                  </h3>
                  <p>{engine?.message || 'Checking connection…'}</p>
                  <code>{engine?.version}</code>
                  <p>Authenticate in your terminal:</p>
                  <pre>{engineId === 'claude' ? 'claude auth login' : 'codex login'}</pre>
                  <button
                    className="secondary"
                    onClick={() =>
                      void act(async () => setEngine(await api('/engine?engine=' + engineId)))
                    }
                  >
                    Check connection
                  </button>
                  <dl>
                    {Object.entries(engine?.capabilities ?? {}).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>
                          {typeof value === 'boolean'
                            ? value
                              ? 'Supported'
                              : 'Unsupported'
                            : value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </article>
                <article className="card">
                  <h2>Execution settings</h2>
                  <SettingsForm
                    value={data.settings}
                    save={(s) => void act(() => api('/settings', 'PUT', s))}
                  />
                </article>
                <article className="card">
                  <h2>Project memory</h2>
                  <p>
                    {project?.name || 'Select a project'} · Relevant context only. Never store
                    secrets.
                  </p>
                  <textarea
                    rows={12}
                    value={memory}
                    onChange={(e) => setMemory(e.target.value)}
                    placeholder="Requirements, architecture, conventions and known issues"
                  />
                  <button
                    disabled={!project}
                    className="primary"
                    onClick={() =>
                      void act(() => api('/projects/' + projectId, 'PATCH', { memory }))
                    }
                  >
                    Save memory
                  </button>
                </article>
              </section>
            ) : nav === 'Agent Builder' ? (
              <AgentBuilder
                agents={data.agents}
                selectedId={agentId}
                select={setAgentId}
                save={(a) => void act(() => api('/agents/' + a.id, 'PUT', a))}
              />
            ) : nav === 'Projects' ? (
              <section className="project-grid">
                {data.projects.map((p) => (
                  <article className="card project-card" key={p.id}>
                    <div className="project-icon">
                      <Folder size={24} />
                    </div>
                    <h2>{p.name}</h2>
                    <code>{p.path}</code>
                    <p>
                      {p.archived ? 'Archived' : 'Active workspace'} ·{' '}
                      {data.runs.filter((r) => r.projectId === p.id).length} runs
                    </p>
                    <div className="actions">
                      <button
                        className="primary"
                        onClick={() => {
                          setProjectId(p.id);
                          setNav('Dashboard');
                        }}
                      >
                        Open workspace <ArrowUpRight size={14} />
                      </button>
                      <button
                        className="secondary"
                        onClick={() =>
                          void act(() =>
                            api('/projects/' + p.id, 'PATCH', { archived: !p.archived }),
                          )
                        }
                      >
                        {p.archived ? 'Restore' : 'Archive'}
                      </button>
                      <button
                        className="ghost"
                        onClick={() => {
                          const updated = window.prompt('Project name', p.name);
                          if (updated)
                            void act(() => api('/projects/' + p.id, 'PATCH', { name: updated }));
                        }}
                      >
                        Rename
                      </button>
                    </div>
                  </article>
                ))}
                <button className="add-project" onClick={() => setShowCreate(true)}>
                  <Plus />
                  <h3>Create or open a project</h3>
                  <span>Keep context and history in one workspace</span>
                </button>
              </section>
            ) : nav === 'Approval Center' ? (
              <section className="approvals">
                {approvals.length ? (
                  approvals.map((r) => (
                    <article className="card" key={r.id}>
                      <div className="section-title">
                        <h2>
                          <ShieldCheck size={18} /> ตรวจสอบก่อนเริ่มงาน
                        </h2>
                        <Badge status={r.status} />
                      </div>
                      <h3>{data.projects.find((p) => p.id === r.projectId)?.name}</h3>
                      <p>{r.prompt}</p>
                      <code>{data.projects.find((p) => p.id === r.projectId)?.path}</code>
                      <p>
                        Permission: <b>{r.permission}</b>.{' '}
                        {r.permission === 'workspace-write'
                          ? 'เริ่มพัฒนา: อนุญาตให้ทีม Agent ที่เปิดใช้งานแก้ไฟล์ในโปรเจกต์นี้เฉพาะงานนี้ ไม่เปลี่ยนสิทธิ์ Agent ถาวร และ Master วางแผนแบบอ่านอย่างเดียว'
                          : 'อ่านโค้ดก่อน: วิเคราะห์และตอบคำถามใน sandbox แบบอ่านอย่างเดียว ไม่อนุญาตให้แก้ไฟล์'}
                      </p>
                      <p>
                        ตรวจชื่อโปรเจกต์และคำสั่งด้านบนก่อนอนุมัติ งานนี้ไม่อนุญาตให้ push, merge หรือ deploy
                        โดยอัตโนมัติ
                      </p>
                      <div className="actions">
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            void act(() =>
                              api('/runs/' + r.id + '/approval', 'POST', {
                                approved: true,
                                grantWorkspaceWrite: r.permission === 'workspace-write',
                              }),
                            )
                          }
                        >
                          <Check size={14} /> อนุมัติและเริ่มงาน
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            void act(() =>
                              api('/runs/' + r.id + '/approval', 'POST', { approved: false }),
                            )
                          }
                        >
                          Reject
                        </button>
                        <button
                          className="ghost"
                          onClick={() => {
                            selectRun(r);
                            setNav('Dashboard');
                          }}
                        >
                          Inspect plan
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <Empty title="No approvals pending">Runs will wait here before executing.</Empty>
                )}
              </section>
            ) : nav === 'Task Queue' || nav === 'History' ? (
              <section className="card">
                <div className="section-title">
                  <h2>{nav === 'History' ? 'Recorded runs' : 'Task queue'}</h2>
                  <button
                    className="secondary"
                    onClick={() =>
                      void act(() =>
                        api('/settings', 'PUT', {
                          ...data.settings,
                          queuePaused: !data.settings.queuePaused,
                        }),
                      )
                    }
                  >
                    {data.settings.queuePaused ? <Play size={14} /> : <Pause size={14} />}{' '}
                    {data.settings.queuePaused ? 'Resume queue' : 'Pause queue'}
                  </button>
                </div>
                {projectRuns.length ? (
                  projectRuns.map((r) => (
                    <div className="run-row" key={r.id}>
                      <button
                        onClick={() => {
                          selectRun(r);
                          setNav('Dashboard');
                        }}
                      >
                        <strong>{r.prompt}</strong>
                        <small>
                          {data.projects.find((p) => p.id === r.projectId)?.name} ·{' '}
                          {new Date(r.createdAt).toLocaleString()} · {r.tasks.length} tasks
                        </small>
                      </button>
                      <Badge status={r.status} />
                      {!['completed', 'cancelled', 'failed'].includes(r.status) && (
                        <button
                          className="icon"
                          aria-label="Cancel run"
                          onClick={() =>
                            void act(() => api('/runs/' + r.id + '/cancel', 'POST', {}))
                          }
                        >
                          <Square size={15} />
                        </button>
                      )}
                    </div>
                  ))
                ) : (
                  <Empty title="No recorded runs">Submit a task in the command center.</Empty>
                )}
              </section>
            ) : nav === 'Dashboard' ? null : (
              <>
                <div className="workspace-toolbar">
                  <div className="workspace-branch">
                    <GitBranch size={14} />
                    <small>{git?.available ? git.branch : 'Git unavailable'}</small>
                  </div>
                  <div className="actions">
                    <select
                      aria-label="Select run"
                      value={runId}
                      onChange={(e) => setRunId(e.target.value)}
                    >
                      <option value="">All project activity</option>
                      {projectRuns.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.prompt.slice(0, 50)} · {r.status}
                        </option>
                      ))}
                    </select>
                    <button
                      className="icon"
                      aria-label="Toggle inspector"
                      onClick={() => setShowInspector(!showInspector)}
                    >
                      <PanelRightClose size={17} />
                    </button>
                  </div>
                </div>
                <div
                  className="workspace-body"
                  style={{
                    gridTemplateColumns: showInspector
                      ? `minmax(0,1fr) 5px ${layout.inspector}px`
                      : 'minmax(0,1fr)',
                  }}
                >
                  <section className="center-workspace">
                    <div className="section-title">
                      <h2>
                        <Layers size={17} />{' '}
                        {nav === 'Workflows' ? 'Execution graph' : 'Agent workspace'}{' '}
                        <span className="count">{data.agents.filter((a) => a.enabled).length}</span>
                      </h2>
                      <div className="live">
                        <i className="online" />
                        {working} working
                      </div>
                    </div>
                    {nav === 'Workflows' ? (
                      run ? (
                        <div className="flow">
                          <ReactFlow
                            fitView
                            nodes={run.tasks.map((t, i) => ({
                              id: t.id,
                              position: { x: (i % 3) * 240, y: Math.floor(i / 3) * 140 },
                              data: { label: `${t.title}\n${t.status}` },
                              style: {
                                background: 'var(--panel)',
                                color: 'var(--text)',
                                border: '1px solid var(--line)',
                                borderRadius: 8,
                              },
                              selected: t.id === taskId,
                            }))}
                            edges={run.tasks.flatMap((t) =>
                              t.dependencies.map((d) => ({
                                id: d + '-' + t.id,
                                source: d,
                                target: t.id,
                                markerEnd: { type: MarkerType.ArrowClosed },
                              })),
                            )}
                            onNodeClick={(_, node) => {
                              const t = run.tasks.find((t) => t.id === node.id);
                              if (t) selectTask(t);
                            }}
                          >
                            <Background />
                            <Controls />
                          </ReactFlow>
                        </div>
                      ) : (
                        <Empty title="Select a run to inspect its graph">
                          Dependencies are generated by the Master Agent.
                        </Empty>
                      )
                    ) : (
                      <>
                        <div className="agent-grid">
                          {data.agents
                            .filter(
                              (a) =>
                                a.enabled &&
                                (nav === 'Agent Teams' ||
                                  a.id === 'master' ||
                                  (run
                                    ? run.tasks.some((t) => t.agentId === a.id)
                                    : [
                                        'frontend',
                                        'backend',
                                        'qa',
                                        'architect',
                                        'security',
                                      ].includes(a.id))),
                            )
                            .map((a) => {
                              const activeTask =
                                (
                                  run?.tasks ??
                                  tasks.filter(
                                    (t) =>
                                      data.runs.find((r) => r.id === t.runId)?.projectId ===
                                      projectId,
                                  )
                                ).find((t) => t.agentId === a.id && t.status === 'working') ??
                                run?.tasks.find((t) => t.agentId === a.id);
                              return (
                                <button
                                  key={a.id}
                                  className={
                                    'agent-card ' +
                                    ((task?.agentId || agentId) === a.id ? 'selected' : '')
                                  }
                                  onClick={() => {
                                    setAgentId(a.id);
                                    setTaskId(activeTask?.id || '');
                                    setShowInspector(true);
                                  }}
                                >
                                  <div className="agent-top">
                                    <div className={'role-icon ' + a.id}>
                                      {a.id === 'master' ? (
                                        <Command size={20} />
                                      ) : a.id === 'qa' ? (
                                        <Check size={20} />
                                      ) : a.id === 'security' ? (
                                        <ShieldCheck size={20} />
                                      ) : (
                                        <Code2 size={20} />
                                      )}
                                    </div>
                                    <Badge status={activeTask?.status || 'idle'} />
                                  </div>
                                  <h3>{a.name}</h3>
                                  <p>{activeTask?.title || a.description}</p>
                                  <div className="agent-meta">
                                    <span>{a.model || 'Default model'}</span>
                                    <span>Codex CLI</span>
                                  </div>
                                  <div className="agent-progress">
                                    {activeTask?.status === 'working' ? (
                                      <span className="indeterminate">
                                        In progress · measurement unavailable
                                      </span>
                                    ) : (
                                      <span>
                                        {activeTask?.status === 'completed'
                                          ? 'Task completed'
                                          : activeTask
                                            ? `${activeTask.attempt} attempt(s)`
                                            : 'Ready for assignment'}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                        </div>
                        <div className="section-title task-heading">
                          <h2>Execution plan</h2>
                          <small>
                            {run
                              ? `${run.tasks.filter((t) => t.status === 'completed').length} / ${run.tasks.length} tasks completed`
                              : 'Select a run to inspect tasks'}
                          </small>
                        </div>
                        {run ? (
                          run.tasks.map((t, i) => (
                            <button
                              className={'task-row ' + (t.id === taskId ? 'selected' : '')}
                              key={t.id}
                              onClick={() => selectTask(t)}
                            >
                              <span className="task-number">{String(i + 1).padStart(2, '0')}</span>
                              <div>
                                <strong>{t.title}</strong>
                                <small>
                                  {data.agents.find((a) => a.id === t.agentId)?.name} ·{' '}
                                  {t.dependencies.length} dependencies
                                </small>
                              </div>
                              <Badge status={t.status} />
                            </button>
                          ))
                        ) : (
                          <div className="quiet-empty">ยังไม่มีงาน พิมพ์คำสั่งในช่องด้านบนเพื่อเริ่มต้น</div>
                        )}
                      </>
                    )}
                  </section>
                  {showInspector && (
                    <>
                      <div
                        className="resize vertical"
                        onPointerDown={(e) => resize('inspector', e)}
                      />
                      <aside className="inspector">
                        <div className="inspector-label">
                          AGENT INSPECTOR <Search size={14} />
                        </div>
                        <div className="inspector-agent">
                          <div className="role-icon">
                            <Code2 size={19} />
                          </div>
                          <div>
                            <h3>{selectedAgent?.name || 'Select an agent'}</h3>
                            <small>
                              {selectedAgent?.provider} · {selectedAgent?.model || 'Default model'}
                            </small>
                          </div>
                        </div>
                        <div className="inspector-tabs">
                          {[
                            'Overview',
                            'Activity',
                            'Files',
                            'Source',
                            'Diff',
                            'Decisions',
                            'Communication',
                            'Terminal',
                            'Tests',
                            'History',
                          ].map((t) => (
                            <button
                              className={tab === t ? 'active' : ''}
                              key={t}
                              onClick={() => setTab(t)}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                        <div className="inspector-content">
                          {tab === 'Overview' ? (
                            <>
                              <Badge status={task?.status || 'idle'} />
                              <dl>
                                <div>
                                  <dt>Current task</dt>
                                  <dd>{task?.title || 'No task assigned'}</dd>
                                </div>
                                <div>
                                  <dt>Started</dt>
                                  <dd>
                                    {task?.startedAt
                                      ? new Date(task.startedAt).toLocaleString()
                                      : 'Not started'}
                                  </dd>
                                </div>
                                <div>
                                  <dt>Attempts</dt>
                                  <dd>{task?.attempt ?? 0}</dd>
                                </div>
                                <div>
                                  <dt>Dependencies</dt>
                                  <dd>{task?.dependencies.length ?? 0}</dd>
                                </div>
                                <div>
                                  <dt>Session</dt>
                                  <dd>{task?.threadId || 'Not available'}</dd>
                                </div>
                                <div>
                                  <dt>Permission</dt>
                                  <dd>{run?.permission || selectedAgent?.permission}</dd>
                                </div>
                              </dl>
                              {task?.error && <p className="error-text">{task.error}</p>}
                              {task?.status === 'failed' && (
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    void act(() =>
                                      api('/runs/' + runId + '/retry', 'POST', { taskId: task.id }),
                                    )
                                  }
                                >
                                  Request retry
                                </button>
                              )}
                              {run &&
                                !['completed', 'failed', 'cancelled'].includes(run.status) && (
                                  <button
                                    className="danger"
                                    onClick={() =>
                                      void act(() => api('/runs/' + runId + '/cancel', 'POST', {}))
                                    }
                                  >
                                    Cancel run
                                  </button>
                                )}
                            </>
                          ) : tab === 'Files' ? (
                            <>
                              <input
                                placeholder="Filter files…"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                              />
                              <div className="file-list">
                                {files
                                  .filter((f) => f.toLowerCase().includes(query.toLowerCase()))
                                  .map((f) => (
                                    <button key={f} onClick={() => void openFile(f)}>
                                      <Code2 size={13} />
                                      {f}
                                    </button>
                                  ))}
                              </div>
                              <button
                                className="ghost"
                                onClick={() =>
                                  void act(async () =>
                                    setFiles(
                                      (await api('/projects/' + projectId + '/files')).files,
                                    ),
                                  )
                                }
                              >
                                Refresh files
                              </button>
                              <h4>Observed file changes</h4>
                              {selectedEvents
                                .filter((e) => e.type.startsWith('file.'))
                                .map((e) => (
                                  <div className="event-small" key={e.seq}>
                                    {e.type}: {String(e.payload.path)}
                                  </div>
                                ))}
                            </>
                          ) : tab === 'Source' ? (
                            <>
                              <div className="source-label">
                                {filename || 'Choose a file in Files'} <span>READ ONLY</span>
                              </div>
                              <div className="editor">
                                <Editor
                                  height="460px"
                                  path={filename}
                                  theme={theme === 'dark' ? 'vs-dark' : 'light'}
                                  value={source}
                                  options={{
                                    readOnly: true,
                                    minimap: { enabled: false },
                                    fontSize: 12,
                                    scrollBeyondLastLine: false,
                                    automaticLayout: true,
                                  }}
                                />
                              </div>
                            </>
                          ) : tab === 'Diff' ? (
                            <>
                              <button
                                className="secondary"
                                onClick={() =>
                                  void act(async () =>
                                    setGit(await api('/projects/' + projectId + '/git')),
                                  )
                                }
                              >
                                Refresh Git diff
                              </button>
                              <pre>
                                {git?.available
                                  ? git.diff ||
                                    'No tracked changes. Untracked files appear in status.'
                                  : git?.error || 'Git unavailable'}
                              </pre>
                              <h4>Git status</h4>
                              <pre>{git?.status || 'Not available'}</pre>
                            </>
                          ) : tab === 'Decisions' ? (
                            <>
                              <p className="muted">
                                Agent summaries only. Private reasoning is not collected.
                              </p>
                              <pre>{task?.output || 'No summary available.'}</pre>
                            </>
                          ) : tab === 'Tests' ? (
                            <>
                              <p className="muted">
                                Structured test reporting is not available in this adapter. Actual
                                command output below may contain test results; coverage and pass
                                counts are not inferred.
                              </p>
                              {selectedEvents
                                .filter((e) => e.type === 'command.completed')
                                .map((e) => (
                                  <EventRow event={e} key={e.seq} />
                                ))}
                            </>
                          ) : (
                            <>
                              {selectedEvents
                                .filter((e) =>
                                  tab === 'Communication'
                                    ? e.type === 'agent.message'
                                    : tab === 'Terminal'
                                      ? e.type.startsWith('command.')
                                      : tab === 'History'
                                        ? e.type.startsWith('task.')
                                        : true,
                                )
                                .slice(-100)
                                .reverse()
                                .map((e) => (
                                  <EventRow event={e} key={e.seq} />
                                ))}
                              {!selectedEvents.length && (
                                <div className="quiet-empty">No recorded activity yet.</div>
                              )}
                            </>
                          )}
                        </div>
                      </aside>
                    </>
                  )}
                </div>
                <div className="resize horizontal" onPointerDown={(e) => resize('bottom', e)} />
                <section className="bottom-panel" style={{ height: layout.bottom }}>
                  <div className="bottom-tabs">
                    {['Execution logs', 'Terminal', 'Communication', 'AI usage', 'Replay'].map(
                      (t) => (
                        <button
                          key={t}
                          className={bottom === t ? 'active' : ''}
                          onClick={() => {
                            setBottom(t);
                            setReplay(t === 'Replay');
                          }}
                        >
                          {t === 'Terminal' ? (
                            <Terminal size={13} />
                          ) : t === 'Communication' ? (
                            <MessageSquare size={13} />
                          ) : t === 'AI usage' ? (
                            <Zap size={13} />
                          ) : (
                            <Activity size={13} />
                          )}{' '}
                          {t}
                          {t === 'AI usage' && runTokens.reports > 0 && (
                            <em className="usage-badge">{runTokens.total.toLocaleString()}</em>
                          )}
                        </button>
                      ),
                    )}
                    <span>{visibleEvents.length} recorded events</span>
                  </div>
                  {bottom === 'Replay' && (
                    <div className="replay-controls">
                      <button
                        aria-label="Previous event"
                        onClick={() => setReplayIndex(Math.max(0, replayIndex - 1))}
                      >
                        ‹
                      </button>
                      <button onClick={() => setPlaying(!playing)}>
                        {playing ? 'Pause' : 'Play'}
                      </button>
                      <button
                        aria-label="Next event"
                        onClick={() =>
                          setReplayIndex(Math.min(runEvents.length - 1, replayIndex + 1))
                        }
                      >
                        ›
                      </button>
                      <input
                        aria-label="Replay position"
                        type="range"
                        min={0}
                        max={Math.max(0, runEvents.length - 1)}
                        value={replayIndex}
                        onChange={(e) => setReplayIndex(+e.target.value)}
                      />
                      <select
                        aria-label="Replay speed"
                        value={speed}
                        onChange={(e) => setSpeed(+e.target.value)}
                      >
                        {[0.5, 1, 2, 4].map((s) => (
                          <option key={s} value={s}>
                            {s}×
                          </option>
                        ))}
                      </select>
                      <small>Recorded playback · No commands executed</small>
                    </div>
                  )}
                  <div className="log-list">
                    {bottom === 'AI usage' ? (
                      <Usage
                        events={runEvents}
                        scope={runId ? 'this run' : projectId ? 'this project' : 'all runs'}
                      />
                    ) : (
                      visibleEvents
                        .filter((e) =>
                          bottom === 'Terminal'
                            ? e.type.startsWith('command.')
                            : bottom === 'Communication'
                              ? e.type === 'agent.message'
                              : true,
                        )
                        .slice(-200)
                        .reverse()
                        .map((e) => (
                          <div key={e.seq} className="log-row">
                            <time>{new Date(e.timestamp).toLocaleTimeString()}</time>
                            <span className="log-agent">{e.agentId || 'system'}</span>
                            <span
                              className={
                                'event-type ' + (e.type.includes('failed') ? 'error-text' : '')
                              }
                            >
                              {e.type}
                            </span>
                            <pre>{JSON.stringify(e.payload)}</pre>
                          </div>
                        ))
                    )}
                    {!visibleEvents.length && bottom !== 'AI usage' && (
                      <div className="quiet-empty">
                        Runtime events will appear here when a run starts. No AI calls are used for
                        monitoring.
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}
          </>
        )}
        <footer>
          <span>
            <i className={connected ? 'online' : 'offline'} /> Local workspace
          </span>
          <span>
            Real execution only <span className="footer-dot">·</span>{' '}
            {data?.settings.inspection || 'balanced'} mode <span className="footer-dot">·</span>{' '}
            {data?.settings.queuePaused ? 'Queue paused' : 'Queue ready'}
          </span>
          <span>
            TJR Agent Studio <small>v0.1.0</small>
          </span>
        </footer>
      </main>
      {showCreate && (
        <div className="modal-backdrop">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Add a project"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const p = await api<Project>('/projects', 'POST', {
                  name,
                  path: createNew ? undefined : localPath,
                  create: createNew,
                });
                setProjectId(p.id);
                setShowCreate(false);
                setName('');
                setLocalPath('');
                setNav('Dashboard');
              });
            }}
          >
            <div className="section-title">
              <h2>
                <Folder size={20} /> Add a project
              </h2>
              <button
                type="button"
                className="icon"
                aria-label="Close dialog"
                onClick={() => setShowCreate(false)}
              >
                ×
              </button>
            </div>
            <p>Each project has its own workspace, memory, and run history.</p>
            <label>
              Project name
              <input
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
              />
            </label>
            <label>
              Workspace
              <select
                aria-label="Workspace"
                value={String(createNew)}
                onChange={(e) => setCreateNew(e.target.value === 'true')}
              >
                <option value="true">Create new local workspace</option>
                <option value="false">Open existing local directory</option>
              </select>
            </label>
            {!createNew && (
              <>
                <button
                  type="button"
                  className="secondary browse-folder"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      const result = await api<{
                        cancelled: boolean;
                        path?: string;
                        name?: string;
                      }>('/workspace/pick', 'POST', {});
                      if (!result.cancelled && result.path) {
                        setLocalPath(result.path);
                        setName((current) => current || result.name || '');
                      }
                    })
                  }
                >
                  <Folder size={17} />
                  {busy ? 'กำลังเลือกโฟลเดอร์…' : 'เลือกโฟลเดอร์…'}
                </button>
                <p className="muted">เปิดหน้าต่างเลือกโฟลเดอร์ของ macOS แล้วเลือกโฟลเดอร์หลักของโปรเจกต์</p>
                <label>
                  Absolute directory path
                  <input
                    required
                    placeholder="เลือกโฟลเดอร์ หรือวาง path ที่นี่"
                    value={localPath}
                    onChange={(e) => setLocalPath(e.target.value)}
                  />
                </label>
              </>
            )}
            <p className="muted">
              GitHub: clone the repository locally, then open its directory here. In-app cloning is
              planned.
            </p>
            <button className="primary" disabled={busy}>
              Add project <ArrowUpRight size={15} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
function EventRow({ event }: { event: StudioEvent }) {
  return (
    <div className="timeline-event">
      <div>
        <span className="timeline-dot" />
        <strong>{event.type}</strong>
        <time>{new Date(event.timestamp).toLocaleTimeString()}</time>
      </div>
      <pre>{JSON.stringify(event.payload, null, 2)}</pre>
    </div>
  );
}
function ScopeCard({ scope }: { scope: RunScope }) {
  const list = (items: string[], empty: string) =>
    items.length ? (
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    ) : (
      <p className="scope-empty">{empty}</p>
    );
  return (
    <section className="scope-card" aria-label="ขอบเขตงานที่ Master เข้าใจ">
      <p className="scope-understanding">
        <span>Master เข้าใจว่า</span>
        {scope.understanding}
      </p>
      <div className="scope-columns">
        <div>
          <h4>จะแก้</h4>
          {list(scope.include, 'ไม่ได้ระบุ')}
        </div>
        <div>
          <h4>จะไม่แตะ</h4>
          {list(scope.exclude, 'ไม่ได้ระบุ')}
        </div>
        <div className={scope.outsideImpacts.length ? 'scope-impact' : ''}>
          <h4>กระทบฟีเจอร์อื่น</h4>
          {list(scope.outsideImpacts, 'ไม่มี')}
        </div>
      </div>
    </section>
  );
}
function TokenCount({ events }: { events: StudioEvent[] }) {
  const t = runTokenTotals(events);
  return (
    <span
      className="token-count"
      title={
        t.reports
          ? `input ${t.input.toLocaleString()} (cached ${t.cached.toLocaleString()}) · output ${t.output.toLocaleString()} · ${t.reports} engine reports`
          : 'Engine has not reported token usage for this run yet'
      }
    >
      <Zap size={12} />
      {t.reports ? (
        <>
          <strong>ใช้ไป {t.total.toLocaleString()} tokens</strong>
          <small>
            input {t.input.toLocaleString()} (cached {t.cached.toLocaleString()}) · output{' '}
            {t.output.toLocaleString()}
          </small>
        </>
      ) : (
        'tokens: ยังไม่มีรายงาน'
      )}
    </span>
  );
}
type QuotaWindow = { usedPercent: number; windowMinutes: number; resetsAt: number };
const quotaWindowLabel = (m: number) =>
  m === 10080 ? 'สัปดาห์' : m % 1440 === 0 ? `${m / 1440} วัน` : `${Math.round(m / 60)} ชม.`;
function QuotaLeft({ events, engine }: { events: StudioEvent[]; engine: 'codex' | 'claude' }) {
  // Account-wide, so the latest report from any run is the most current one.
  const latest = [...events]
    .reverse()
    .find((e) => e.type === 'usage.quota' && (e.payload?.engine ?? 'codex') === engine);
  if (!latest) return null;
  const q = latest.payload as { primary?: QuotaWindow; secondary?: QuotaWindow };
  const now = Date.now() / 1000;
  const part = (w: QuotaWindow | undefined, resetFormat: 'time' | 'date') => {
    if (!w) return null;
    if (w.resetsAt && w.resetsAt < now) return `${quotaWindowLabel(w.windowMinutes)} รีเซ็ตแล้ว`;
    const reset = w.resetsAt ? new Date(w.resetsAt * 1000) : undefined;
    const when = reset
      ? resetFormat === 'time'
        ? reset.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : reset.toLocaleDateString([], { day: '2-digit', month: '2-digit' })
      : '';
    return `${quotaWindowLabel(w.windowMinutes)} ${Math.max(0, Math.round(100 - w.usedPercent))}%${when ? ` (รีเซ็ต ${when})` : ''}`;
  };
  const parts = [part(q.primary, 'time'), part(q.secondary, 'date')].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span
      className="token-count quota-left"
      title={`Reported by ${engine === 'claude' ? 'Claude' : 'Codex'} at ${new Date(latest.timestamp).toLocaleString()}`}
    >
      {engine === 'claude' ? 'Claude' : 'GPT'} เหลือ {parts.join(' · ')}
      <small>
        · ณ{' '}
        {new Date(latest.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </small>
    </span>
  );
}
function runTokenTotals(events: StudioEvent[]) {
  return sumTokenUsage(
    events.filter((e) => e.type === 'usage.updated').map((e) => e.payload?.usage),
  );
}
function Usage({ events, scope }: { events: StudioEvent[]; scope: string }) {
  const usage = events.filter((e) => e.type === 'usage.updated');
  const totals = runTokenTotals(events);
  return usage.length ? (
    <div className="usage-list">
      {totals.reports > 0 && (
        <section className="usage-total" aria-label={`Tokens used ${scope}`}>
          <span>Tokens used {scope}</span>
          <strong>{totals.total.toLocaleString()}</strong>
          <small>
            input {totals.input.toLocaleString()} (cached {totals.cached.toLocaleString()}) · output{' '}
            {totals.output.toLocaleString()} · {totals.reports} engine report
            {totals.reports === 1 ? '' : 's'}
          </small>
        </section>
      )}
      {usage.map((e) => (
        <div key={e.seq}>
          <strong>
            {e.agentId} · {e.taskId?.slice(0, 8)}
          </strong>
          <pre>{JSON.stringify(e.payload.usage, null, 2)}</pre>
        </div>
      ))}
      <p>Usage limits and remaining quota: Not available. No paid fallback.</p>
    </div>
  ) : (
    <div className="quiet-empty">
      Token usage: Not available. Usage appears only when reported by the engine.
    </div>
  );
}
function SettingsForm({ value, save }: { value: Settings; save: (s: Settings) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(draft);
      }}
    >
      {(['maxConcurrent', 'maxRetries', 'maxRuntime'] as const).map((key) => (
        <label key={key}>
          {key === 'maxConcurrent'
            ? 'Maximum concurrent agents'
            : key === 'maxRetries'
              ? 'Maximum retries (manual)'
              : 'Maximum runtime (seconds)'}
          <input
            type="number"
            min={key === 'maxRuntime' ? 10 : key === 'maxRetries' ? 0 : 1}
            max={key === 'maxRuntime' ? 3600 : key === 'maxRetries' ? 5 : 8}
            value={draft[key]}
            onChange={(e) => setDraft({ ...draft, [key]: +e.target.value })}
          />
        </label>
      ))}
      <label>
        Inspection mode
        <select
          value={draft.inspection}
          onChange={(e) =>
            setDraft({ ...draft, inspection: e.target.value as Settings['inspection'] })
          }
        >
          <option value="eco">Eco</option>
          <option value="balanced">Balanced</option>
          <option value="deep">Deep inspection (manual source review)</option>
        </select>
      </label>
      <p>
        Human approval: Enabled
        <br />
        Automatic production deployment: Disabled
        <br />
        Failed tasks require a manual retry.
      </p>
      <button className="primary">Save settings</button>
    </form>
  );
}
function AgentBuilder({
  agents,
  selectedId,
  select,
  save,
}: {
  agents: Agent[];
  selectedId: string;
  select: (id: string) => void;
  save: (a: Agent) => void;
}) {
  const [draft, setDraft] = useState<Agent>();
  useEffect(() => setDraft(agents.find((a) => a.id === selectedId)), [selectedId, agents]);
  return (
    <div className="builder-grid">
      <article className="card">
        <div className="section-title">
          <h2>Agent registry</h2>
          <button
            className="icon"
            aria-label="Add custom agent"
            onClick={() =>
              setDraft({
                id: 'custom-' + Date.now(),
                name: 'Custom Agent',
                role: 'Custom specialist',
                description: 'Describe this agent',
                instructions: 'Work on the assigned task within project security policy.',
                provider: 'codex',
                model: '',
                tools: ['sandboxed runtime tools'],
                permission: 'read-only',
                enabled: true,
                maxRuntime: 600,
                maxRetry: 2,
                dependencies: [],
              })
            }
          >
            <Plus size={17} />
          </button>
        </div>
        {agents.map((a) => (
          <button
            key={a.id}
            className={'registry-row ' + (draft?.id === a.id ? 'selected' : '')}
            onClick={() => select(a.id)}
          >
            <Box size={15} />
            {a.name}
            <span>{a.enabled ? 'Enabled' : 'Disabled'}</span>
          </button>
        ))}
      </article>
      {draft && (
        <article className="card">
          <h2>Configure agent</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(draft);
              select(draft.id);
            }}
          >
            {(['name', 'role', 'description', 'model'] as const).map((key) => (
              <label key={key}>
                {key}
                <input
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  required={key !== 'model'}
                  placeholder={key === 'model' ? 'Use Codex default model' : ''}
                />
              </label>
            ))}
            <label>
              System instructions
              <textarea
                rows={8}
                value={draft.instructions}
                onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
              />
            </label>
            <label>
              Default permission (advanced)
              <select
                value={draft.permission}
                onChange={(e) =>
                  setDraft({ ...draft, permission: e.target.value as Agent['permission'] })
                }
              >
                <option value="read-only">Read-only</option>
                <option value="workspace-write">Workspace write</option>
              </select>
            </label>
            <label>
              Maximum runtime (seconds)
              <input
                type="number"
                min={10}
                max={3600}
                value={draft.maxRuntime}
                onChange={(e) => setDraft({ ...draft, maxRuntime: +e.target.value })}
              />
            </label>
            <label>
              Maximum retries
              <input
                type="number"
                min={0}
                max={5}
                value={draft.maxRetry}
                onChange={(e) => setDraft({ ...draft, maxRetry: +e.target.value })}
              />
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              />{' '}
              Agent enabled
            </label>
            <p className="muted">
              Provider: Codex CLI. Tools are controlled by the runtime sandbox; per-tool permissions
              and alternative providers are planned.
            </p>
            <button className="primary">Save agent</button>
          </form>
        </article>
      )}
    </div>
  );
}
