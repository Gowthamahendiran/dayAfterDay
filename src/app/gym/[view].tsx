import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GymWorkspace } from '../../gym-ui/GymWorkspace';
import { colors } from '../../fitness/ui';

const tabs = new Set(['dashboard', 'schedules', 'queue', 'history', 'notes']);

export default function GymRoute() {
  const { view, id } = useLocalSearchParams<{ view: string; id?: string }>();
  return <GymRouteContent key={view + ':' + (id || '')} view={view} id={id} />;
}

function GymRouteContent({ view, id }: { view: string; id?: string }) {
  const router = useRouter();
  const [activeView, setActiveView] = useState(view);
  const [visited, setVisited] = useState<string[]>([view]);
  const isTabRoute = tabs.has(view);
  const go = useCallback((next: string, item?: string) => {
    if (isTabRoute && tabs.has(next) && !item) {
      setVisited(previous => previous.includes(next) ? previous : [...previous, next]);
      setActiveView(next);
      return;
    }
    if (next === view && !item) return;
    if (view === 'note-folder' && next === 'notes' && router.canGoBack()) {
      router.back();
      return;
    }
    const route = { pathname: '/gym/[view]' as const, params: { view: next, ...(item ? { id: item } : {}) } };
    if (tabs.has(next)) router.replace(route);
    else router.push(route);
  }, [isTabRoute, router, view]);
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/gym/[view]', params: { view: 'dashboard' } });
  }, [router]);
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
    <GymWorkspace view={isTabRoute ? activeView : view} id={id} visitedTabs={isTabRoute ? visited : undefined}
      go={go} back={back} />
  </SafeAreaView>;
}
