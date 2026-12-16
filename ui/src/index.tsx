import { useAppApi, useLanguageGeneration } from '@kirocrew/app-sdk'
import { bindApi } from './api'
import LinesPage from './LinesPage'

export default function DeliverySquadApp() {
  bindApi(useAppApi())
  useLanguageGeneration()
  return <LinesPage />
}
