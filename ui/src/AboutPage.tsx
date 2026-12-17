import { useEffect, useState } from 'react'
import { ContentSkeleton, ErrorNotice } from '@kirocrew/app-sdk/ui'
import SquadIcon from './SquadIcon'
import { squadApi, type About } from './api'

export default function AboutPage() {
  const [about, setAbout] = useState<About | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    squadApi.about().then(setAbout, (e) => setError((e as Error).message))
  }, [])

  if (error) return <ErrorNotice title="Could not read the app details" message={error} />
  if (!about) return <ContentSkeleton rows={3} />

  return (
    <section className="dsq-about">
      <SquadIcon size={72} />
      <h2>{about.display_name}</h2>
      {about.version && <p className="dsq-about-version">Version {about.version}</p>}
      {about.description && <p className="dsq-about-desc">{about.description}</p>}
      {about.author && <p className="dsq-hint">By {about.author}</p>}
    </section>
  )
}
