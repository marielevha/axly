"use client";
import { createContext, useContext, type ReactNode } from 'react';

const FeaturesContext = createContext({ communityOnly: false, supportEnabled: false });
export function AppFeatures({ communityOnly, supportEnabled = false, children }: { communityOnly: boolean; supportEnabled?: boolean; children: ReactNode }) {
  return <FeaturesContext.Provider value={{ communityOnly, supportEnabled: !communityOnly && supportEnabled }}>{children}</FeaturesContext.Provider>;
}
export const useAppFeatures = () => useContext(FeaturesContext);
