import { Redirect } from 'expo-router';

export default function LegacyScreenRoute() {
  return <Redirect href={{ pathname: '/gym/[view]', params: { view: 'dashboard' } }} />;
}
