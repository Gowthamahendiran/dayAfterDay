import { Redirect } from 'expo-router';

export default function LegacyRoute() {
  return <Redirect href={{ pathname: '/gym/[view]', params: { view: 'dashboard' } }} />;
}
