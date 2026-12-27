import { createContext, useContext } from 'react';

export const GymLogoutContext = createContext<(() => Promise<void>) | null>(null);
export const useGymLogout = () => useContext(GymLogoutContext);

export const GymProfileContext = createContext<{ name: string; createdAt: string; userId: string } | null>(null);
export const useGymProfile = () => useContext(GymProfileContext);
