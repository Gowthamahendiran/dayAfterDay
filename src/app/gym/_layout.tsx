import { Stack } from 'expo-router';
import App from '../../../App';
import { GymPreferencesProvider, useGymPreferencesReady } from '../../gym-ui/GymHomePanels';
import { GymDataProvider } from '../../gym-ui/GymDataProvider';

export default function GymLayout() {
  return <App><GymPreferencesProvider><GymStartup /></GymPreferencesProvider></App>;
}

function GymStartup() {
  const preferencesReady = useGymPreferencesReady();
  return <GymDataProvider preferencesReady={preferencesReady}>
    <Stack screenOptions={{ headerShown: false, animation: 'none' }} />
  </GymDataProvider>;
}
