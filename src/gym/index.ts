import { auth as firebaseAuth } from '../config/firebase';
import { subscribeToGymAuthChanges } from './firestoreHelpers.ts';
import {
  createFirestoreGymRepositories,
  type FirestoreAdapterDeps,
} from './firestoreRepositories.ts';
import { GymService } from './services.ts';

export * from './models';
export * from './nestedModels';
export * from './repositories';
export * from './domain.ts';
export * from './inputValidation.ts';
export * from './firestoreHelpers.ts';
export * from './firestoreRepositories.ts';
export { GymService } from './services.ts';

export const gymRepositories = createFirestoreGymRepositories();
export const gymService = new GymService(gymRepositories);

export function createGymService(deps?: FirestoreAdapterDeps): GymService {
  return new GymService(createFirestoreGymRepositories(deps));
}

export function subscribeGymAuthState(onAuthChange: (uid: string | null) => void): () => void {
  return subscribeToGymAuthChanges(firebaseAuth, onAuthChange);
}
