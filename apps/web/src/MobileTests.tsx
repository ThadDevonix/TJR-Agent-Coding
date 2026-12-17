import { useEffect, useState } from 'react';
import type { ImageAttachment } from '../../../packages/shared/src/types';
import type { MobileJob } from '../../server/src/mobile-tests';
async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/mobile-tests' + url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Native test request failed');
  return result;
}
export default function MobileTests({
  projectId,
  onAttach,
}: {
  projectId: string;
  onAttach: (image: ImageAttachment) => void;
}) {
  const [platform, setPlatform] = useState<'ios' | 'android'>('ios');
  const [action, setAction] = useState('devices');
  const [device, setDevice] = useState('');
  const [appId, setAppId] = useState('');
  const [workspace, setWorkspace] = useState('ios/PONIXPlus.xcworkspace');
  const [scheme, setScheme] = useState('PONIXPlus');
  const [jobs, setJobs] = useState<MobileJob[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let valid = true;
    setJobs([]);
    setError('');
    const load = async () => {
      if (!projectId) return;
      try {
        const next = await request<MobileJob[]>('?projectId=' + encodeURIComponent(projectId));
        if (valid) setJobs(next);
      } catch (e) {
        if (valid) setError((e as Error).message);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 1500);
    return () => {
      valid = false;
      clearInterval(timer);
    };
  }, [projectId]);
  async function act(task: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await task();
      setJobs(await request<MobileJob[]>('?projectId=' + encodeURIComponent(projectId)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  let devices: { id: string; name: string }[] = [];
  const inventory = [...jobs]
    .reverse()
    .find(
      (job) =>
        job.request.platform === platform &&
        job.request.action === 'devices' &&
        job.status === 'completed',
    );
  if (inventory) {
    try {
      if (platform === 'ios') {
        const parsed = JSON.parse(inventory.output) as {
          devices: Record<
            string,
            { udid: string; name: string; state: string; isAvailable: boolean }[]
          >;
        };
        devices = Object.values(parsed.devices)
          .flat()
          .filter((device) => device.isAvailable)
          .map((device) => ({ id: device.udid, name: `${device.name} · ${device.state}` }));
      } else
        devices = inventory.output
          .split('\n')
          .filter((line) => /^emulator-\d+\s+device\b/.test(line))
          .map((line) => ({ id: line.split(/\s+/)[0], name: line }));
    } catch {
      devices = [];
    } // Raw inventory remains visible below if a tool changes its format.
  }
  return (
    <details
      className="mobile-tests"
      open={
        jobs.some((job) => job.status === 'waiting_approval' || job.status === 'working') ||
        undefined
      }
    >
      <summary>ทดสอบมือถือ · Simulator / Emulator</summary>
      <p>
        แยกจากสิทธิ์ Agent · ต้องอนุมัติคำสั่งนี้ก่อนรันบนเครื่อง ภาพที่ถ่ายเป็นหน้าจออุปกรณ์ ณ เวลานั้น
        ไม่ใช่ผลยืนยันว่าแอปผ่านทุกกรณี
      </p>
      <div className="mobile-test-controls">
        <label>
          แพลตฟอร์ม
          <select
            aria-label="แพลตฟอร์มทดสอบ"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as 'ios' | 'android');
              setDevice('');
            }}
          >
            <option value="ios">iOS Simulator</option>
            <option value="android">Android Emulator</option>
          </select>
        </label>
        <label>
          การทดสอบ
          <select
            aria-label="คำสั่งทดสอบมือถือ"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            <option value="devices">ดูอุปกรณ์</option>
            <option value="boot">เปิด iOS Simulator</option>
            <option value="launch">เปิดแอปที่ติดตั้งแล้ว</option>
            <option value="screenshot">ถ่าย Screenshot จริง</option>
            <option value="build">Build native project</option>
          </select>
        </label>
        {action !== 'devices' && action !== 'build' && (
          <label>
            อุปกรณ์
            {devices.length > 0 && (
              <select
                aria-label="เลือกอุปกรณ์จากรายการ"
                value={device}
                onChange={(e) => setDevice(e.target.value)}
              >
                <option value="">เลือกอุปกรณ์</option>
                {devices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
            <input
              aria-label="อุปกรณ์ทดสอบ"
              placeholder={platform === 'ios' ? 'Simulator UUID จากรายการอุปกรณ์' : 'emulator-5554'}
              value={device}
              onChange={(e) => setDevice(e.target.value.trim())}
            />
          </label>
        )}
        {action === 'launch' && (
          <label>
            Bundle / Application ID
            <input value={appId} onChange={(e) => setAppId(e.target.value.trim())} />
          </label>
        )}
        {action === 'build' && platform === 'ios' && (
          <>
            <label>
              Workspace ในโปรเจกต์
              <input value={workspace} onChange={(e) => setWorkspace(e.target.value)} />
            </label>
            <label>
              Scheme
              <input value={scheme} onChange={(e) => setScheme(e.target.value)} />
            </label>
          </>
        )}
        <button
          type="button"
          disabled={busy || !projectId}
          onClick={() =>
            void act(() =>
              request('', {
                projectId,
                platform,
                action,
                device,
                ...(appId ? { appId } : {}),
                ...(action === 'build' && platform === 'ios' ? { workspace, scheme } : {}),
              }),
            )
          }
        >
          เตรียมคำสั่งทดสอบ
        </button>
      </div>
      {action === 'build' && (
        <p>
          รันสคริปต์ build ของโปรเจกต์บนเครื่องโดยตรง โปรดตรวจคำสั่งก่อนอนุมัติ ต้องมี native project/dependencies
          พร้อมแล้ว; ระบบไม่ prebuild หรือติดตั้ง SDK ให้เอง
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {[...jobs]
        .reverse()
        .sort(
          (a, b) =>
            Number(['waiting_approval', 'working'].includes(b.status)) -
            Number(['waiting_approval', 'working'].includes(a.status)),
        )
        .slice(0, 30)
        .map((job) => (
          <article className="mobile-job" key={job.id}>
            <strong>
              {job.request.platform} · {job.request.action} ·{' '}
              {
                {
                  waiting_approval: 'รออนุมัติ',
                  working: 'กำลังรัน',
                  completed: 'คำสั่งสำเร็จ',
                  failed: 'ไม่สำเร็จ',
                  cancelled: 'ยกเลิกแล้ว',
                }[job.status]
              }
            </strong>
            <pre>
              {job.command} {job.args.map((arg) => JSON.stringify(arg)).join(' ')}
            </pre>
            {job.status === 'waiting_approval' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void act(() => request('/' + job.id + '/approval', { approved: true }))
                }
              >
                อนุมัติรันทดสอบบนเครื่อง
              </button>
            )}
            {['waiting_approval', 'working'].includes(job.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act(() => request('/' + job.id + '/cancel', {}))}
              >
                ยกเลิกการทดสอบ
              </button>
            )}
            {job.output && <pre>{job.output}</pre>}
            {job.screenshot && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const response = await fetch('/api/mobile-tests/' + job.id + '/screenshot');
                    if (!response.ok) throw new Error('โหลดภาพทดสอบไม่สำเร็จ');
                    const blob = await response.blob();
                    if (blob.size > 5 * 1024 * 1024)
                      throw new Error('ภาพเกิน 5 MB เปิดดูภาพได้ แต่ยังแนบให้ Agent ไม่ได้');
                    const dataUrl = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result));
                      reader.onerror = () => reject(new Error('อ่านภาพไม่สำเร็จ'));
                      reader.readAsDataURL(blob);
                    });
                    onAttach({ name: `${job.request.platform}-${job.id}.png`, dataUrl });
                  })
                }
              >
                แนบภาพนี้ให้ Agent
              </button>
            )}
            {job.screenshot && (
              <a
                href={'/api/mobile-tests/' + job.id + '/screenshot'}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  alt={'Screenshot จริง ' + job.request.device}
                  src={'/api/mobile-tests/' + job.id + '/screenshot'}
                />
              </a>
            )}
          </article>
        ))}
    </details>
  );
}
