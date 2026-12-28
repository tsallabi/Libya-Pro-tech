import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/readex-pro/wght.css';
import './app.css';
import { Chat } from './components/chat';
import { Home } from './components/home';
import { LessonList } from './components/lesson-list';
import { LessonPage } from './components/lesson-page';
import { Me } from './components/me';
import { NotFound } from './components/not-found';
import { Shell } from './components/shell';
import { Subscribe } from './components/subscribe';
import { findLesson } from './content/lessons';
import { refreshQuota } from './lib/quota';
import { watchSync } from './lib/sync';
import { useRoute } from './router';

const APP = 'ليبيا برو AI';

function App() {
  const { path } = useRoute();
  const lesson = path.startsWith('/lessons/') ? findLesson(path.slice(9)) : undefined;
  const [title, page] =
    path === '/' ? ['', <Home />]
    : path === '/lessons' ? ['الدروس', <LessonList />]
    : lesson ? [lesson.title, <LessonPage lesson={lesson} />]
    : path === '/chat' ? ['الدردشة', <Chat />]
    : path === '/subscribe' ? ['الاشتراك', <Subscribe />]
    : path === '/me' ? ['حسابي', <Me />]
    : ['الصفحة غير موجودة', <NotFound />];
  useEffect(() => { document.title = title ? `${title} | ${APP}` : APP; }, [title]);
  return <Shell path={path}>{page}</Shell>;
}

void refreshQuota();
watchSync();
addEventListener('online', () => void refreshQuota());
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
