"use client";

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { useCustomer } from '@/store/customer.store';
import GoogleAuthButton from '@/components/auth/GoogleAuthButton';
import { EmailService } from '@/services/email.service';
import Layout from '@/components/layout/Layout';
import {
  UserIcon,
  EnvelopeIcon,
  LockClosedIcon,
  PhoneIcon,
  BuildingOfficeIcon,
  ShieldCheckIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';

const registerSchema = yup.object({
  full_name: yup.string().trim().required('Full name is required'),
  email: yup.string().trim().email('Please enter a valid email address').required('Email address is required'),
  email_code: yup.string().defined().default(''),
  password: yup.string().min(6, 'Password must be at least 6 characters').required('Password is required'),
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('password')], 'Passwords must match')
    .required('Please confirm your password'),
  phone: yup.string().defined().default(''),
  company: yup.string().defined().default(''),
});

type RegisterFormData = yup.InferType<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const { register: registerUser, isLoading, isAuthenticated } = useCustomer();

  const [emailCfg, setEmailCfg] = useState<{
    enabled: boolean;
    verification_enabled: boolean;
    code_resend_seconds: number;
    code_expiry_minutes: number;
  }>({
    enabled: true,
    verification_enabled: true,
    code_resend_seconds: 60,
    code_expiry_minutes: 10,
  });

  const [step, setStep] = useState<'details' | 'verify'>('details');
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [emailExistsErr, setEmailExistsErr] = useState(false);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  const {
    register,
    handleSubmit,
    trigger,
    watch,
    setValue,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: yupResolver(registerSchema),
    defaultValues: {
      full_name: '',
      email: '',
      email_code: '',
      password: '',
      confirmPassword: '',
      phone: '',
      company: '',
    },
  });

  const emailValue = watch('email');
  const codeValue = watch('email_code');
  const verificationRequired = Boolean(emailCfg.enabled && emailCfg.verification_enabled);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await EmailService.getPublicConfig();
        setEmailCfg({
          enabled: Boolean(cfg.enabled),
          verification_enabled: Boolean(cfg.verification_enabled),
          code_resend_seconds: cfg.code_resend_seconds || 60,
          code_expiry_minutes: cfg.code_expiry_minutes || 10,
        });
      } catch {
        // Keep safe default (enabled) so UI never hides verification prematurely
      }
    })();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'verify') {
      setTimeout(() => codeInputRef.current?.focus(), 80);
    }
  }, [step]);

  useEffect(() => {
    if (isAuthenticated) {
      router.push('/account');
    }
  }, [isAuthenticated, router]);

  const dispatchVerificationCode = async (targetEmail: string, moveToVerifyStep: boolean) => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    setEmailExistsErr(false);
    setSendingCode(true);
    try {
      await EmailService.sendCode({ email: cleanEmail, purpose: 'register' });
      toast.success(`6-digit verification code sent to ${cleanEmail}`);
      setCooldown(emailCfg.code_resend_seconds || 60);
      if (moveToVerifyStep) {
        setStep('verify');
      }
    } catch (e: any) {
      const msg = String(e?.message || 'Failed to send verification code');
      if (msg.toLowerCase().includes('already registered')) {
        setEmailExistsErr(true);
      }
      toast.error(msg);
    } finally {
      setSendingCode(false);
    }
  };

  // Step 1 CTA: validate all fields, then automatically email the 6-digit OTP and open Step 2
  const handleContinueAndSendCode = async () => {
    const valid = await trigger(['full_name', 'email', 'password', 'confirmPassword', 'phone', 'company']);
    if (!valid) return;

    const cleanEmail = String(emailValue || '').trim().toLowerCase();
    if (!verificationRequired) {
      await handleSubmit(onSubmit)();
      return;
    }

    if (cooldown > 0) {
      // Code was already sent recently for this email; advance smoothly to Step 2
      setStep('verify');
      return;
    }

    await dispatchVerificationCode(cleanEmail, true);
  };

  const handleResendCode = async () => {
    if (cooldown > 0 || sendingCode) return;
    const cleanEmail = String(emailValue || '').trim().toLowerCase();
    if (!cleanEmail) {
      setStep('details');
      return;
    }
    await dispatchVerificationCode(cleanEmail, false);
  };

  const onSubmit = async (data: RegisterFormData) => {
    try {
      const { confirmPassword, ...registerData } = data;
      const cleanCode = String(registerData.email_code || '').replace(/\D/g, '').trim();

      if (verificationRequired && cleanCode.length < 6) {
        if (step === 'details') {
          await handleContinueAndSendCode();
          return;
        }
        toast.error('Please enter the 6-digit verification code sent to your email');
        return;
      }

      await registerUser({
        ...registerData,
        email: registerData.email.trim().toLowerCase(),
        email_code: cleanCode,
      });
      toast.success('Email verified! Welcome to Vcocnc.');
      router.push('/account');
    } catch (error: any) {
      const msg = String(error?.message || 'Registration failed');
      if (msg.toLowerCase().includes('already registered')) {
        setEmailExistsErr(true);
        setStep('details');
      }
      toast.error(msg);
    }
  };

  const emailCodeReg = register('email_code');

  return (
    <Layout>
      <div className="min-h-screen bg-zinc-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            {step === 'details' ? 'Create your Vcocnc account' : 'Verify your email'}
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-amber-600 hover:text-amber-500">
              Sign in
            </Link>
          </p>

          {verificationRequired && (
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-600">
              <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${step === 'details' ? 'bg-zinc-900 text-white' : 'bg-emerald-600 text-white'}`}>
                {step === 'verify' ? '✓' : '1'}
              </span>
              <span className={step === 'details' ? 'text-zinc-950 font-semibold' : 'text-zinc-500'}>Account Info</span>
              <span className="text-zinc-300">→</span>
              <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${step === 'verify' ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-500'}`}>
                2
              </span>
              <span className={step === 'verify' ? 'text-zinc-950 font-semibold' : 'text-zinc-500'}>Email Code</span>
            </div>
          )}
        </div>

        <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white py-7 px-5 sm:px-8 rounded-xl border border-zinc-200 shadow-xs">
            {step === 'details' && (
              <GoogleAuthButton returnUrl="/account" label="Sign up with Google" dividerText="or register with email" />
            )}

            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
              {step === 'details' ? (
                <>
                  {/* Full Name */}
                  <div>
                    <label htmlFor="full_name" className="block text-xs font-semibold text-zinc-700 mb-1">
                      Full Name *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <UserIcon className="h-4 w-4 text-zinc-400" />
                      </div>
                      <input
                        {...register('full_name')}
                        type="text"
                        autoComplete="name"
                        className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                        placeholder="John Smith"
                      />
                    </div>
                    {errors.full_name && <p className="mt-1 text-xs text-rose-600">{errors.full_name.message}</p>}
                  </div>

                  {/* Email */}
                  <div>
                    <label htmlFor="email" className="block text-xs font-semibold text-zinc-700 mb-1">
                      Work Email Address *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <EnvelopeIcon className="h-4 w-4 text-zinc-400" />
                      </div>
                      <input
                        {...register('email', {
                          onChange: () => setEmailExistsErr(false),
                        })}
                        type="email"
                        autoComplete="email"
                        className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                        placeholder="you@company.com"
                      />
                    </div>
                    {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
                    {emailExistsErr && (
                      <p className="mt-1 text-xs text-rose-600">
                        This email is already registered.{' '}
                        <Link href="/login" className="underline font-semibold">
                          Sign in instead →
                        </Link>
                      </p>
                    )}
                  </div>

                  {/* Password + Confirm */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="password" className="block text-xs font-semibold text-zinc-700 mb-1">
                        Password *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <LockClosedIcon className="h-4 w-4 text-zinc-400" />
                        </div>
                        <input
                          {...register('password')}
                          type="password"
                          autoComplete="new-password"
                          className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                          placeholder="Min 6 chars"
                        />
                      </div>
                      {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
                    </div>

                    <div>
                      <label htmlFor="confirmPassword" className="block text-xs font-semibold text-zinc-700 mb-1">
                        Confirm Password *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <LockClosedIcon className="h-4 w-4 text-zinc-400" />
                        </div>
                        <input
                          {...register('confirmPassword')}
                          type="password"
                          autoComplete="new-password"
                          className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                          placeholder="Repeat password"
                        />
                      </div>
                      {errors.confirmPassword && (
                        <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>
                      )}
                    </div>
                  </div>

                  {/* Optional Company & Phone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="company" className="block text-xs font-semibold text-zinc-700 mb-1">
                        Company <span className="font-normal text-zinc-400">(optional)</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <BuildingOfficeIcon className="h-4 w-4 text-zinc-400" />
                        </div>
                        <input
                          {...register('company')}
                          type="text"
                          autoComplete="organization"
                          className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                          placeholder="Company name"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="phone" className="block text-xs font-semibold text-zinc-700 mb-1">
                        Phone <span className="font-normal text-zinc-400">(optional)</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <PhoneIcon className="h-4 w-4 text-zinc-400" />
                        </div>
                        <input
                          {...register('phone')}
                          type="tel"
                          autoComplete="tel"
                          className="pl-9 block w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm placeholder-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                          placeholder="+1 555 0100"
                        />
                      </div>
                    </div>
                  </div>

                  {verificationRequired ? (
                    <div className="pt-2 space-y-2.5">
                      <button
                        type="button"
                        onClick={handleContinueAndSendCode}
                        disabled={sendingCode}
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 transition"
                      >
                        <ShieldCheckIcon className="h-4 w-4" />
                        {sendingCode ? 'Sending verification code...' : 'Continue & Send Verification Code'}
                      </button>
                      <p className="text-center text-xs text-zinc-500">
                        A 6-digit verification code will be sent automatically to your email.
                      </p>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 transition"
                    >
                      {isLoading ? 'Creating account...' : 'Create Account'}
                    </button>
                  )}
                </>
              ) : (
                /* Step 2: Enter 6-Digit Email Verification Code */
                <div className="space-y-5">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-2.5">
                    <CheckCircleIcon className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed text-emerald-900">
                      We sent a 6-digit verification code to{' '}
                      <strong className="font-semibold break-all">{String(emailValue || '').trim().toLowerCase()}</strong>.
                      The code expires in {emailCfg.code_expiry_minutes} minutes.
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="email_code" className="block text-xs font-semibold text-zinc-700">
                        6-Digit Verification Code *
                      </label>
                      <button
                        type="button"
                        onClick={() => setStep('details')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900"
                      >
                        <ArrowLeftIcon className="h-3 w-3" />
                        Change email
                      </button>
                    </div>
                    <input
                      {...emailCodeReg}
                      ref={(el) => {
                        emailCodeReg.ref(el);
                        codeInputRef.current = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setValue('email_code', digits, { shouldValidate: true });
                      }}
                      className="block w-full rounded-lg border border-zinc-300 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.5em] text-zinc-950 placeholder-zinc-300 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                      placeholder="000000"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || String(codeValue || '').trim().length < 6}
                    className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 transition"
                  >
                    {isLoading ? 'Verifying & creating account...' : 'Verify & Create Account'}
                  </button>

                  <div className="flex items-center justify-between text-xs text-zinc-500 pt-1 border-t border-zinc-100">
                    <span>Didn&apos;t receive it? Check Spam / Junk.</span>
                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={cooldown > 0 || sendingCode}
                      className="font-semibold text-zinc-900 hover:underline disabled:text-zinc-400 disabled:no-underline"
                    >
                      {cooldown > 0 ? `Resend in ${cooldown}s` : sendingCode ? 'Sending...' : 'Resend code'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </Layout>
  );
}
