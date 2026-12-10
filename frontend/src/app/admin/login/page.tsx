'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';
import { useLogin } from '@/hooks/useAuth';
import { LoginRequest } from '@/types';
import { useAdminI18n } from '@/lib/admin-i18n';

export default function AdminLoginPage() {
  const { t } = useAdminI18n();
  const [showPassword, setShowPassword] = useState(false);
  const loginMutation = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>();

  const onSubmit = async (data: LoginRequest) => {
    try {
      await loginMutation.mutateAsync(data);
      // Redirect will be handled by the useLogin hook
    } catch (error) {
      // Error handling is done in the useLogin hook
      console.error('Login failed:', error);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fafafa] px-4 py-12">
      <div className="w-full max-w-[390px] space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-base font-bold text-white">
            V
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950">
            {t('admin.login.title', 'Sign in to Vcocnc')}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {t('admin.login.subtitle', 'Admin console')}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-2xs">
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
            <div>
              <label htmlFor="username" className="mb-1.5 block text-xs font-medium text-zinc-700">
                {t('admin.login.username', 'Username')}
              </label>
              <input
                {...register('username', {
                  required: t('admin.login.usernameRequired', 'Username is required'),
                  minLength: {
                    value: 3,
                    message: t('admin.login.usernameMin', 'Username must be at least 3 characters')
                  }
                })}
                type="text"
                autoComplete="username"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                placeholder={t('admin.login.usernamePlaceholder', 'Enter your username')}
              />
              {errors.username && (
                <p className="mt-1 text-xs text-rose-600">{errors.username.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-zinc-700">
                {t('admin.login.password', 'Password')}
              </label>
              <div className="relative">
                <input
                  {...register('password', {
                    required: t('admin.login.passwordRequired', 'Password is required'),
                    minLength: {
                      value: 6,
                      message: t('admin.login.passwordMin', 'Password must be at least 6 characters')
                    }
                  })}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  placeholder={t('admin.login.passwordPlaceholder', 'Enter your password')}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-zinc-400 hover:text-zinc-700"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              )}
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label className="flex items-center gap-2 text-xs text-zinc-600">
                <input
                  id="remember-me"
                  name="remember-me"
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900"
                />
                {t('admin.login.remember', 'Remember me')}
              </label>
              <Link href="/admin/forgot-password" className="text-xs font-medium text-zinc-600 hover:text-zinc-950">
                {t('admin.login.forgot', 'Forgot password?')}
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || loginMutation.isPending}
              className="flex w-full items-center justify-center rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting || loginMutation.isPending ? (
                <span className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  {t('admin.login.signingIn', 'Signing in...')}
                </span>
              ) : (
                t('admin.login.signIn', 'Sign in')
              )}
            </button>
          </form>

          {loginMutation.error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {loginMutation.error.message || t('admin.login.failed', 'Login failed. Please try again.')}
            </div>
          )}
        </div>

        <p className="text-center text-xs text-zinc-400">
          © {new Date().getFullYear()} Vcocnc · Industrial Automation Spare Parts
        </p>
      </div>
    </div>
  );
}
