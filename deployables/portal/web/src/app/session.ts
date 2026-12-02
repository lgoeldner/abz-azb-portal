/* The signed-in person (/me) for every page, and the small query helper the pages share. */
import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type Category, type Me } from '../api';

export const Session = createContext<Me>(null!);
export const useSession = () => useContext(Session);
export function useData<T>(path: string, enabled = true) {
  return useQuery({ queryKey: [path], queryFn: () => api<T>(path), enabled });
}
// Tickets, Bereiche and documents follow the server's PROJECT_MANAGEMENT flag
export const projectsEnabled = (me: Me) => !!me.project_management;
export const isBallot = (kind: Category['kind']) => kind === 'person' || kind === 'proposal' || kind === 'words';
