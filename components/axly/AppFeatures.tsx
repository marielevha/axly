"use client";
import { createContext, useContext, type ReactNode } from 'react';

const FeaturesContext = createContext({ communityOnly: false });
export function AppFeatures({ communityOnly, children }: { communityOnly: boolean; children: ReactNode }) {
  return <FeaturesContext.Provider value={{ communityOnly }}>{children}</FeaturesContext.Provider>;
}
export const useAppFeatures = () => useContext(FeaturesContext);
