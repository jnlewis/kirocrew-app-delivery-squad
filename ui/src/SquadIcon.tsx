/** The Delivery Squad logo (same drawing as assets/icon.svg). */
const SPARK = 'M0-24Q3-3 21 0Q3 3 0 24Q-3 3-21 0Q-3-3 0-24'

export default function SquadIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden focusable="false">
      <rect width="100" height="100" rx="23" fill="#C3FA64" />
      <path d="M19 49 37 67 68 36" stroke="#152517" strokeWidth={11} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path transform="translate(73 65) scale(0.62)" fill="#152517" d={SPARK} />
      <path transform="translate(33 29) scale(0.41)" fill="#152517" d={SPARK} />
    </svg>
  )
}
