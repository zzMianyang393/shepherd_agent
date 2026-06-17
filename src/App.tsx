import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Home from '@/pages/Home'
import ProjectPage from '@/pages/Project'
import BiblePage from '@/pages/Bible'
import StudioPage from '@/pages/Studio'
import JobsPage from '@/pages/Jobs'
import SettingsPage from '@/pages/Settings'
import ChapterPage from '@/pages/Chapter'
import TimelinePage from '@/pages/Timeline'
import ThreadsPage from '@/pages/Threads'

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/projects/:projectId" element={<ProjectPage />} />
        <Route path="/projects/:projectId/bible" element={<BiblePage />} />
        <Route path="/projects/:projectId/studio" element={<StudioPage />} />
        <Route path="/projects/:projectId/timeline" element={<TimelinePage />} />
        <Route path="/projects/:projectId/threads" element={<ThreadsPage />} />
        <Route path="/projects/:projectId/chapters/:chapterId" element={<ChapterPage />} />
      </Routes>
    </Router>
  )
}
