import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, WorkerProfile, EmployerProfile, UserRole } from '../types/index.ts';
import {
  fetchAuthStatus,
  fetchCurrentUser,
  switchUser,
  loginWithPassword,
  signupWithPassword,
  requestOtp,
  verifyOtpCode,
  registerWorker as apiRegisterWorker,
  registerEmployer as apiRegisterEmployer,
  getAuthToken,
  setAuthToken,
  AuthStatusResponse,
} from '../services/api.ts';
import { supabase } from '../lib/supabaseClient.ts';

interface AuthContextType {
  user: User | null;
  workerProfile: WorkerProfile | null;
  employerProfile: EmployerProfile | null;
  role: UserRole;
  loading: boolean;
  accessToken: string | null;
  authStatus: AuthStatusResponse | null;
  switchActiveUser: (userId: string) => Promise<void>;
  loginWithEmailPassword: (email: string, password: string) => Promise<void>;
  signupWithEmailPassword: (payload: {
    email: string;
    password: string;
    name: string;
    role: 'worker' | 'employer';
    phone?: string;
    city?: string;
    state?: string;
  }) => Promise<{ requiresEmailConfirmation?: boolean; message?: string }>;
  sendPhoneOtp: (phone: string) => Promise<{ message: string }>;
  verifyPhoneOtp: (phone: string, otp: string) => Promise<void>;
  signOut: () => Promise<void>;
  registerNewWorker: (data: any) => Promise<void>;
  registerNewEmployer: (data: any) => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [workerProfile, setWorkerProfile] = useState<WorkerProfile | null>(null);
  const [employerProfile, setEmployerProfile] = useState<EmployerProfile | null>(null);
  const [accessToken, setAccessTokenState] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshSession = useCallback(async () => {
    try {
      const token = await getAuthToken();
      setAccessTokenState(token);
      if (!token) {
        setUser(null);
        setWorkerProfile(null);
        setEmployerProfile(null);
        return;
      }

      const data = await fetchCurrentUser();
      setUser(data.user);
      setWorkerProfile(data.workerProfile);
      setEmployerProfile(data.employerProfile);
    } catch {
      // Invalid or expired token: clear stale credential and treat as signed-out
      setAuthToken(null);
      setAccessTokenState(null);
      setUser(null);
      setWorkerProfile(null);
      setEmployerProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus()
      .then((status) => setAuthStatus(status))
      .catch(() => {});

    refreshSession();

    if (supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.access_token) {
          setAuthToken(session.access_token);
          refreshSession();
        }
      });
      return () => listener.subscription.unsubscribe();
    }
  }, [refreshSession]);

  const switchActiveUser = async (userId: string) => {
    setLoading(true);
    try {
      const res = await switchUser(userId);
      if (res.accessToken) {
        setAuthToken(res.accessToken);
        setAccessTokenState(res.accessToken);
      }
      await refreshSession();
    } finally {
      setLoading(false);
    }
  };

  const loginWithEmailPassword = async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await loginWithPassword(email, password);
      if (res.accessToken) {
        setAuthToken(res.accessToken);
        setAccessTokenState(res.accessToken);
      }
      await refreshSession();
    } finally {
      setLoading(false);
    }
  };

  const signupWithEmailPassword = async (payload: {
    email: string;
    password: string;
    name: string;
    role: 'worker' | 'employer';
    phone?: string;
    city?: string;
    state?: string;
  }) => {
    setLoading(true);
    try {
      const res = await signupWithPassword(payload);
      if (res.accessToken) {
        setAuthToken(res.accessToken);
        setAccessTokenState(res.accessToken);
        await refreshSession();
      }
      return {
        requiresEmailConfirmation: res.requiresEmailConfirmation,
        message: res.message,
      };
    } finally {
      setLoading(false);
    }
  };

  const sendPhoneOtp = async (phone: string) => {
    const res = await requestOtp(phone);
    return { message: res.message };
  };

  const verifyPhoneOtp = async (phone: string, otp: string) => {
    setLoading(true);
    try {
      const res = await verifyOtpCode(phone, otp);
      if (res.accessToken) {
        setAuthToken(res.accessToken);
        setAccessTokenState(res.accessToken);
      }
      await refreshSession();
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setAuthToken(null);
    setAccessTokenState(null);
    setUser(null);
    setWorkerProfile(null);
    setEmployerProfile(null);
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
  };

  const registerNewWorker = async (data: any) => {
    setLoading(true);
    try {
      await apiRegisterWorker(data);
      await refreshSession();
    } finally {
      setLoading(false);
    }
  };

  const registerNewEmployer = async (data: any) => {
    setLoading(true);
    try {
      await apiRegisterEmployer(data);
      await refreshSession();
    } finally {
      setLoading(false);
    }
  };

  const role: UserRole = user?.role || 'worker';

  return (
    <AuthContext.Provider
      value={{
        user,
        workerProfile,
        employerProfile,
        role,
        loading,
        accessToken,
        authStatus,
        switchActiveUser,
        loginWithEmailPassword,
        signupWithEmailPassword,
        sendPhoneOtp,
        verifyPhoneOtp,
        signOut,
        registerNewWorker,
        registerNewEmployer,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
