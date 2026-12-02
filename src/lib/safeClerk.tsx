import React, { createContext, useContext } from 'react';
import {
  Show as ClerkShow,
  SignIn as ClerkSignIn,
  SignUp as ClerkSignUp,
  UserButton as ClerkUserButton,
  UserProfile as ClerkUserProfile,
} from '@clerk/react';

export interface SafeClerkUser {
  id: string;
  fullName?: string | null;
  firstName?: string | null;
  username?: string | null;
  imageUrl?: string;
  primaryEmailAddress?: { emailAddress?: string | null } | null;
  emailAddresses?: Array<{ emailAddress?: string | null }>;
  publicMetadata?: Record<string, unknown>;
  unsafeMetadata?: Record<string, unknown>;
}

export interface SafeClerkState {
  clerkAvailable: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  user: SafeClerkUser | null;
  openSignIn: (opts?: Record<string, unknown>) => void;
  openSignUp: (opts?: Record<string, unknown>) => void;
  signOut: () => Promise<void>;
}

const DEFAULT_SAFE_CLERK_STATE: SafeClerkState = {
  clerkAvailable: false,
  isLoaded: true,
  isSignedIn: false,
  user: null,
  openSignIn: () => {},
  openSignUp: () => {},
  signOut: async () => {},
};

const SafeClerkContext = createContext<SafeClerkState>(DEFAULT_SAFE_CLERK_STATE);

export function SafeClerkStateProvider({
  value,
  children,
}: {
  value: SafeClerkState;
  children: React.ReactNode;
}) {
  return <SafeClerkContext.Provider value={value}>{children}</SafeClerkContext.Provider>;
}

/**
 * Safe replacement for @clerk/react useUser().
 * Never throws "useUser can only be used within the <ClerkProvider /> component"
 * even when Clerk is disabled, missing a publishable key, or failed to initialize.
 */
export function useUser(): {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: SafeClerkUser | null;
} {
  const ctx = useContext(SafeClerkContext);
  return {
    isLoaded: ctx.isLoaded,
    isSignedIn: ctx.isSignedIn,
    user: ctx.user,
  };
}

/**
 * Safe replacement for @clerk/react useClerk().
 */
export function useClerk(): {
  openSignIn: (opts?: Record<string, unknown>) => void;
  openSignUp: (opts?: Record<string, unknown>) => void;
  signOut: () => Promise<void>;
} {
  const ctx = useContext(SafeClerkContext);
  return {
    openSignIn: ctx.openSignIn,
    openSignUp: ctx.openSignUp,
    signOut: ctx.signOut,
  };
}

class ClerkWidgetBoundary extends React.Component<
  { fallback?: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  constructor(props: { fallback?: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.warn('[ClerkWidgetBoundary]', error.message);
  }

  render() {
    if (this.state.failed) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

export function Show({
  when,
  children,
}: {
  when: 'signed-in' | 'signed-out';
  children: React.ReactNode;
}) {
  const { clerkAvailable, isLoaded, isSignedIn } = useContext(SafeClerkContext);
  if (!clerkAvailable) {
    if (when === 'signed-out') return <>{children}</>;
    return null;
  }
  if (!isLoaded) return null;
  if (when === 'signed-in' && !isSignedIn) return null;
  if (when === 'signed-out' && isSignedIn) return null;

  return (
    <ClerkWidgetBoundary>
      <ClerkShow when={when}>{children}</ClerkShow>
    </ClerkWidgetBoundary>
  );
}

export function UserButton(props: React.ComponentProps<typeof ClerkUserButton>) {
  const { clerkAvailable, isSignedIn } = useContext(SafeClerkContext);
  if (!clerkAvailable || !isSignedIn) return null;
  return (
    <ClerkWidgetBoundary>
      <ClerkUserButton {...props} />
    </ClerkWidgetBoundary>
  );
}

function ClerkUnavailableCard() {
  const isAr =
    typeof document !== 'undefined' && document.documentElement.dir === 'ltr' ? false : true;
  return (
    <div className="w-full max-w-md rounded-2xl bg-[#0D131F] border border-[#D4AF37]/30 p-5 text-center space-y-2">
      <div className="text-sm font-bold text-[#F2C95D]">
        {isAr ? 'تسجيل الدخول غير متاح حالياً' : 'Sign-In Temporarily Unavailable'}
      </div>
      <p className="text-xs text-slate-300 leading-relaxed">
        {isAr
          ? 'خدمة المصادقة (Clerk) غير مهيأة أو متعذرة في هذه البيئة. يمكنك متابعة تصفح الأسواق والأخبار والدروس بشكل طبيعي.'
          : 'Authentication is currently unavailable or unconfigured in this environment. You can continue browsing Markets, News, and Academy tools normally.'}
      </p>
    </div>
  );
}

export function SignIn(props: React.ComponentProps<typeof ClerkSignIn>) {
  const { clerkAvailable } = useContext(SafeClerkContext);
  if (!clerkAvailable) return <ClerkUnavailableCard />;
  return (
    <ClerkWidgetBoundary fallback={<ClerkUnavailableCard />}>
      <ClerkSignIn {...props} />
    </ClerkWidgetBoundary>
  );
}

export function SignUp(props: React.ComponentProps<typeof ClerkSignUp>) {
  const { clerkAvailable } = useContext(SafeClerkContext);
  if (!clerkAvailable) return <ClerkUnavailableCard />;
  return (
    <ClerkWidgetBoundary fallback={<ClerkUnavailableCard />}>
      <ClerkSignUp {...props} />
    </ClerkWidgetBoundary>
  );
}

export function UserProfile(props: React.ComponentProps<typeof ClerkUserProfile>) {
  const { clerkAvailable } = useContext(SafeClerkContext);
  if (!clerkAvailable) return <ClerkUnavailableCard />;
  return (
    <ClerkWidgetBoundary fallback={<ClerkUnavailableCard />}>
      <ClerkUserProfile {...props} />
    </ClerkWidgetBoundary>
  );
}
