import { useSystem } from '../context/SystemContext';

export function useHealthMonitor() {
  return useSystem();
}
