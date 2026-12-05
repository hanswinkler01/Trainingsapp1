import { useState } from 'react';
import { StoreProvider, useStore } from './state/store';
import { Onboarding } from './ui/Onboarding';
import { Today } from './ui/Today';
import { PlanView } from './ui/PlanView';
import { Coach } from './ui/Coach';
import { Nutrition } from './ui/Nutrition';
import { CalendarView } from './ui/CalendarView';
import { Progress } from './ui/Progress';
import { Profile } from './ui/Profile';
import { Nav, type Tab } from './ui/Nav';

function Shell() {
  const { state } = useStore();
  const [tab, setTab] = useState<Tab>('today');

  if (!state.profile || !state.plan) {
    return <Onboarding />;
  }

  return (
    <>
      <main className="pb-24">
        {tab === 'today' && <Today />}
        {tab === 'plan' && <PlanView />}
        {tab === 'coach' && <Coach />}
        {tab === 'nutrition' && <Nutrition />}
        {tab === 'calendar' && <CalendarView />}
        {tab === 'progress' && <Progress />}
        {tab === 'profile' && <Profile />}
      </main>
      <Nav tab={tab} onChange={setTab} />
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
