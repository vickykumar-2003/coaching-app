import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PlanDefinition, UserRole } from '../shared/constants';
import {
  apiRequest,
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens
} from '../lib/api';

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
}

export interface AuthInstitute {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  city: string | null;
  phone: string;
  email: string | null;
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: string;
  overdueGraceDays: number;
  whatsappDailyLimit: number;
  whatsappFreeCredits: number;
  upiId: string | null;
}

export interface WriteAccessInfo {
  allowed: boolean;
  reason?: string;
}

interface AuthSessionPayload {
  user: AuthUser;
  institute: AuthInstitute;
  writeAccess: WriteAccessInfo;
  planInfo: PlanDefinition;
  accessToken?: string;
  refreshToken?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  institute: AuthInstitute | null;
  writeAccess: WriteAccessInfo;
  planInfo: PlanDefinition | null;
  loading: boolean;
  verifyOtpAndLogin: (phone: string, otp: string) => Promise<void>;
  signupInstitute: (payload: {
    instituteName: string;
    ownerName: string;
    phone: string;
    email?: string;
    city?: string;
    plan?: 'trial' | 'basic' | 'standard' | 'premium';
  }) => Promise<void>;
  refreshSession: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [institute, setInstitute] = useState<AuthInstitute | null>(null);
  const [writeAccess, setWriteAccess] = useState<WriteAccessInfo>({ allowed: true });
  const [planInfo, setPlanInfo] = useState<PlanDefinition | null>(null);
  const [loading, setLoading] = useState(true);

  const applySession = (data: AuthSessionPayload) => {
    setUser(data.user);
    setInstitute(data.institute);
    setWriteAccess(data.writeAccess);
    setPlanInfo(data.planInfo);
    if (data.accessToken && data.refreshToken) {
      setStoredTokens(data.accessToken, data.refreshToken);
    }
  };

  const refreshSession = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<AuthSessionPayload>('/api/v1/auth/me');
      applySession(data);
    } catch {
      clearStoredTokens();
      setUser(null);
      setInstitute(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const verifyOtpAndLogin = async (phone: string, otp: string) => {
    const data = await apiRequest<AuthSessionPayload>('/api/v1/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, otp })
    });
    applySession(data);
  };

  const signupInstitute = async (payload: {
    instituteName: string;
    ownerName: string;
    phone: string;
    email?: string;
    city?: string;
    plan?: 'trial' | 'basic' | 'standard' | 'premium';
  }) => {
    const data = await apiRequest<AuthSessionPayload>('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    applySession(data);
  };

  const logout = () => {
    clearStoredTokens();
    setUser(null);
    setInstitute(null);
    setPlanInfo(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        institute,
        writeAccess,
        planInfo,
        loading,
        verifyOtpAndLogin,
        signupInstitute,
        refreshSession,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
