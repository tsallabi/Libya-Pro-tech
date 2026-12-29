import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './app.css';
import { Chat } from './components/chat';
import { Home } from './components/home';
import { LessonList } from './components/lesson-list';
import { LessonPage } from './components/lesson-page';
import { Me } from './components/me';
import { NotFound } from './components/not-found';
import { Register } from './components/register';
import { Shell } from './components/shell';
import { Subscribe } from './components/subscribe';
import { findLesson } from './content/lessons';
import { loadProfile, useProfile } from './lib/profile';
import { refreshQuota } from './lib/quota';
import { watchSync } from './lib/sync';
import { useRoute } from './router';

const APP = 'ليبيا برو AI';

function App() {
  const { path } = useRoute();
  const { mark } = useProfile();
  const lesson = path.startsWith('/lessons/') ? findLesson(path.slice(9)) : undefined;
  const [title, page] =
    path === '/' ? ['', mark === 'ask' ? <Register first /> : <Home />]
    : path === '/lessons' ? ['الدروس', <LessonList />]
    : lesson ? [lesson.title, <LessonPage lesson={lesson} />]
    : path === '/chat' ? ['الدردشة', <Chat />]
    : path === '/subscribe' ? ['الاشتراك', <Subscribe />]
    : path === '/register' ? ['التسجيل', <Register />]
    : path === '/me' ? ['حسابي', <Me />]
    : ['الصفحة غير موجودة', <NotFound />];
  useEffect(() => { document.title = title ? `${title} | ${APP}` : APP; }, [title]);
  return <Shell path={path}>{page}</Shell>;
}

void refreshQuota();
void loadProfile();
watchSync();
addEventListener('online', () => void refreshQuota());
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
