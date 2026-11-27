// Web module: notices — privacy notices built from the register, translations, publishing and the public page.
import { Megaphone } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { NoticePage } from './NoticePage'
import { NoticesList } from './NoticesList'
import { PublicNotice } from './PublicNotice'

export const module: WebModule = {
  id: 'notices',
  nav: [{ label: 'Privacy notices', path: 'notices', group: 'phase3', icon: Megaphone, order: 20 }],
  routes: [
    { path: 'notices', element: <NoticesList /> },
    { path: 'notices/:id', element: <NoticePage /> },
  ],
  publicPages: { notice: PublicNotice },
  publicLinks: [{ page: 'notice', label: 'Privacy notices', description: 'How we use your personal data — in English and Indian languages, with every earlier version' }],
}
