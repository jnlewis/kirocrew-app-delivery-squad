import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, RefreshCw, RotateCw } from 'lucide-react'
import { Btn, ContentSkeleton, ErrorNotice } from '@kirocrew/app-sdk/ui'
import SquadIcon from './SquadIcon'
import { squadApi, type About, type InstallSource, type UpdateStatus, type VersionCheck } from './api'

const POLL_MS = 2000
// A finished update stays on the page for this long after it started.
const RECENT_SECS = 15 * 60

function sourceLine(s: InstallSource): string {
  if (s.kind === 'git') {
    const where = s.remote || s.source
    return s.branch ? `Installed from ${where}, branch ${s.branch}` : `Installed from ${where}${s.tag ? `, tag ${s.tag}` : ''}`
  }
  if (s.kind === 'folder') return `Installed from the folder ${s.source}`
  return 'Installed from the App Store or a registry'
}

export default function AboutPage() {
  const [about, setAbout] = useState<About | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [check, setCheck] = useState<VersionCheck | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [update, setUpdate] = useState<UpdateStatus | null>(null)
  const [starting, setStarting] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const poll = useRef<number | null>(null)

  const loadAbout = useCallback(() => {
    squadApi.about().then(setAbout, (e) => setError((e as Error).message))
  }, [])

  const stopPolling = () => {
    if (poll.current !== null) window.clearInterval(poll.current)
    poll.current = null
  }

  const follow = useCallback(() => {
    stopPolling()
    poll.current = window.setInterval(() => {
      // While the app restarts its routes are briefly gone; keep asking.
      squadApi.updateStatus().then((s) => {
        setUpdate(s)
        if (s.state !== 'running') {
          stopPolling()
          loadAbout()
        }
      }, () => undefined)
    }, POLL_MS)
  }, [loadAbout])

  useEffect(() => {
    loadAbout()
    squadApi.updateStatus().then((s) => {
      const recent = s.started_at !== undefined && Date.now() / 1000 - s.started_at < RECENT_SECS
      if (s.state === 'running') {
        setUpdate(s)
        follow()
      } else if (recent) {
        setUpdate(s)
      }
    }, () => undefined)
    return stopPolling
  }, [loadAbout, follow])

  async function runCheck() {
    setChecking(true)
    try {
      setCheck(await squadApi.versionCheck())
      setCheckError(null)
    } catch (e) {
      setCheckError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }

  async function runUpdate() {
    setStarting(true)
    try {
      const s = await squadApi.selfUpdate()
      setUpdate(s)
      setUpdateError(null)
      if (s.state === 'running') follow()
    } catch (e) {
      setUpdateError((e as Error).message)
    } finally {
      setStarting(false)
    }
  }

  if (error) return <ErrorNotice title="Could not read the app details" message={error} />
  if (!about) return <ContentSkeleton rows={3} />

  const running = update?.state === 'running'

  return (
    <div className="dsq-about-stack">
      <section className="dsq-about">
        <SquadIcon size={72} />
        <h2>{about.display_name}</h2>
        {about.version && <p className="dsq-about-version">Version {about.version}</p>}
        {about.description && <p className="dsq-about-desc">{about.description}</p>}
        {about.author && <p className="dsq-hint">By {about.author}</p>}
      </section>

      <section className="dsq-update">
        <div className="dsq-update-head">
          <div>
            <h3>Updates</h3>
            {check && <p className="dsq-hint">{sourceLine(check.source)}</p>}
          </div>
          <Btn onClick={() => void runCheck()} busy={checking} disabled={running}>
            <RefreshCw size={13} /> Check for new version
          </Btn>
        </div>

        {checkError && <p className="dsq-err">{checkError}</p>}
        {check && !running && update?.state !== 'updated' && (
          check.error
            ? <p className="dsq-hint dsq-warn">Couldn't check for a new version: {check.error}</p>
            : check.update_available
              ? (
                <div className="dsq-update-ready">
                  <span><strong>Version {check.latest} is available.</strong> You have {check.installed}.</span>
                  <Btn primary busy={starting} onClick={() => void runUpdate()}>
                    <Download size={13} /> Update to {check.latest}
                  </Btn>
                </div>
              )
              : <p className="dsq-hint dsq-ok">You have the latest version ({check.installed}).</p>
        )}
        {check?.update_available && !running && update?.state !== 'updated' && (
          <p className="dsq-hint">
            Update runs <code>kirocrew app update delivery-squad</code>. Delivery Squad restarts, keeps its data and
            settings, and running squads start again on their own.
          </p>
        )}
        {updateError && <p className="dsq-err">{updateError}</p>}

        {running && (
          <p className="dsq-hint dsq-update-running"><RotateCw size={12} className="dsq-spin" /> Updating from {update?.from} to {update?.to}… This page may stop responding for a few seconds while the app restarts.</p>
        )}
        {update?.state === 'updated' && (
          <div className="dsq-update-ready">
            <span className="dsq-ok"><strong>Updated to {update.installed}.</strong> Reload to load the new version's page.</span>
            <Btn primary onClick={() => window.location.reload()}><RotateCw size={13} /> Reload</Btn>
          </div>
        )}
        {update?.state === 'failed' && (
          <p className="dsq-err">The update to {update.to} did not finish. Delivery Squad is still on {update.installed}. The output is below.</p>
        )}
        {update && update.state !== 'idle' && update.log && (
          <details className="dsq-update-log" open={update.state === 'failed'}>
            <summary>Update output</summary>
            <pre>{update.log}</pre>
          </details>
        )}
      </section>
    </div>
  )
}
