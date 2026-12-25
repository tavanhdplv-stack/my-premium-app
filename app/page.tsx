'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import ThemeToggle from './components/ThemeToggle';
import OrderHome from './components/OrderHome';
import homeStyles from './components/Home.module.css';
import PhoneAuth, {
  logoutAdmin,
  returnToPrimaryAdmin,
  restoreSavedSessionFromStorage,
  applySessionToStorage,
  UserAccount,
} from './components/PhoneAuth';
import { verifyExistingAdminSession, needsAccountSecurityUpgrade } from '@/app/lib/authUtils';
import { filterOrdersForCurrentShop, isOrderForCurrentShop, getCurrentShopSlug, canAccessChatRoom } from '@/app/lib/shopFilter';
import { getCustomerItemsCountFromNotes, getCustomerItemsTag } from '@/app/lib/orderLinkUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { supabaseStorefront } from '@/app/lib/supabaseStorefront';
import { getEffectivePermissions, STAFF_ROLE_META } from '@/app/lib/staffUtils';
import Swal from 'sweetalert2';
import { BaseModal } from './components/BaseModal';
import { wasPopHandledByBackStack } from '@/app/lib/backStack';

const TabLoadingFallback = () => (
  <div className="flex items-center justify-center py-20">
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-[3px] border-teal-500 border-t-transparent rounded-full animate-spin" />
      <p className="text-xs font-bold text-slate-400">ກຳລັງໂຫຼດ...</p>
    </div>
  </div>
);

const OrderList = dynamic(() => import('./components/OrderList'), { loading: TabLoadingFallback });
const OrderDashboard = dynamic(() => import('./components/OrderDashboard'), { loading: TabLoadingFallback });
const OrderForm = dynamic(() => import('./components/OrderForm'), { loading: TabLoadingFallback });
const OrderAgent = dynamic(() => import('./components/OrderAgent'), { loading: TabLoadingFallback });
const OrderWallet = dynamic(() => import('./components/OrderWallet'), { loading: TabLoadingFallback });
const OrderSettings = dynamic(() => import('./components/OrderSettings'), { loading: TabLoadingFallback });
const OrderNotes = dynamic(() => import('./components/OrderNotes'), { loading: TabLoadingFallback });
const OtherExpenses = dynamic(() => import('./components/OtherExpenses'), { loading: TabLoadingFallback });
const OrderStock = dynamic(() => import('./components/OrderStock'), { loading: TabLoadingFallback });
const OrderBills = dynamic(() => import('./components/OrderBills'), { loading: TabLoadingFallback });
const OrderCod = dynamic(() => import('./components/OrderCod'), { loading: TabLoadingFallback });
const OrderIssues = dynamic(() => import('./components/OrderIssues'), { loading: TabLoadingFallback });
const OrderStaff = dynamic(() => import('./components/OrderStaff'), { loading: TabLoadingFallback });
const ChatInbox = dynamic(() => import('./components/ChatInbox'), { loading: TabLoadingFallback });
const AccountSecurityUpgradeModal = dynamic(
  () => import('./components/AccountSecurityUpgradeModal').then((m) => m.AccountSecurityUpgradeModal),
  { ssr: false }
);

const CHAT_COMING_SOON = true;

type TabType = 'home' | 'dashboard' | 'add' | 'list' | 'bills' | 'cod' | 'issues' | 'stock' | 'agent' | 'staff' | 'wallet' | 'settings' | 'notes' | 'expenses' | 'chat';

const navConfig: { id: TabType; label: string; icon: string }[] = [
  { id: 'home', label: 'ໜ້າຫຼັກ', icon: 'home' },
  { id: 'list', label: 'ລາຍການອໍເດີ', icon: 'list' },
  { id: 'bills', label: 'ປຣິ້ນບິນ', icon: 'bills' },
  { id: 'cod', label: 'ຈັດການ COD', icon: 'cod' },
  { id: 'issues', label: 'ແຈ້ງບັນຫາ', icon: 'issues' },
  { id: 'stock', label: 'ສິນຄ້າສະຕັອກ', icon: 'stock' },
  { id: 'chat', label: 'ແຊັດລູກຄ້າ', icon: 'chat' },
  { id: 'add', label: 'ເພີ່ມອໍເດີໃໝ່', icon: 'add' },
  { id: 'dashboard', label: 'ລາຍງານ', icon: 'dashboard' },
  { id: 'expenses', label: 'ລາຍຈ່າຍອື່ນໆ', icon: 'expenses' },
  { id: 'agent', label: 'ຕົວແທນຈຳໜ່າຍ', icon: 'agent' },
  { id: 'staff', label: 'ພະນັກງານ', icon: 'staff' },
  { id: 'wallet', label: 'ກະເປົາເງິນ', icon: 'wallet' },
  { id: 'notes', label: 'ໂນ້ດ & ຂໍ້ຄວາມ', icon: 'notes' },
];

const Icon = ({ name, className }: { name: string; className?: string }) => {
  const icons: Record<string, React.ReactNode> = {
    home: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
      </svg>
    ),
    dashboard: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
      </svg>
    ),
    add: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
      </svg>
    ),
    list: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm-.375 5.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
      </svg>
    ),
    bills: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
      </svg>
    ),
    cod: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    issues: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
      </svg>
    ),
    stock: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
      </svg>
    ),
    expenses: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
      </svg>
    ),
    agent: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
      </svg>
    ),
    staff: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5zm6-10.125a1.875 1.875 0 11-3.75 0 1.875 1.875 0 013.75 0zm1.294 6.336a6.721 6.721 0 01-3.17.789 6.721 6.721 0 01-3.168-.789 3.376 3.376 0 016.338 0z" />
      </svg>
    ),
    wallet: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
      </svg>
    ),
    settings: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.56.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.107-1.204l-.527-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    notes: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" />
      </svg>
    ),
    chat: (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a.75.75 0 01-.874-.823c.094-.657.34-1.464.71-2.227C3.067 16.29 2.25 14.254 2.25 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
      </svg>
    ),
  };
  return <>{icons[name] || icons['dashboard']}</>;
};

// Skeleton shown while Firebase initialises on first load
function AppSkeleton() {
  return (
    <div className="relative min-h-screen flex overflow-hidden bg-[var(--background)]">
      {/* Sidebar skeleton */}
      <div className="hidden lg:flex flex-col w-[88px] m-4 rounded-[30px] glass border-r-0 gap-4 p-4">
        <div className="w-11 h-11 rounded-[20px] skeleton-shimmer mx-auto mt-4" />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="w-10 h-10 rounded-[20px] skeleton-shimmer mx-auto" />
        ))}
      </div>
      {/* Main content skeleton */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <div className="glass mx-4 mt-4 rounded-t-[30px] px-10 py-5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl skeleton-shimmer" />
            <div className="space-y-2">
              <div className="w-32 h-5 rounded-lg skeleton-shimmer" />
              <div className="w-56 h-3 rounded-lg skeleton-shimmer" />
            </div>
          </div>
          <div className="flex gap-3">
            <div className="w-10 h-10 rounded-xl skeleton-shimmer" />
            <div className="w-28 h-10 rounded-xl skeleton-shimmer" />
          </div>
        </div>
        {/* Content area */}
        <div className="flex-1 p-10 mx-4 mb-4 rounded-b-[30px] glass !border-t-0 !shadow-none space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-28 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
          <div className="h-64 rounded-2xl skeleton-shimmer" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-48 rounded-2xl skeleton-shimmer" />
            <div className="h-48 rounded-2xl skeleton-shimmer" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [visitedTabs, setVisitedTabs] = useState<Set<TabType>>(() => new Set(['home']));

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  const isStaff = Boolean(currentUser?.isStaff);
  const staffPerms = useMemo(() => getEffectivePermissions(currentUser), [currentUser]);
  const canAccessChat = useMemo(() => {
    if (isStaff) return false;
    return canAccessChatRoom(currentUser || undefined);
  }, [currentUser, isStaff]);

  const canAccessTab = (tab: TabType): boolean => {
    if (tab === 'staff') return !isStaff;
    if (tab === 'wallet') return staffPerms.canViewWallet;
    if (tab === 'dashboard') return staffPerms.canViewDashboard;
    if (tab === 'stock') return staffPerms.canManageStock;
    if (tab === 'expenses') return staffPerms.canManageExpenses;
    if (tab === 'agent') return staffPerms.canManageAgents;
    if (tab === 'chat') return canAccessChat;
    return true;
  };

  useEffect(() => {
    if (pinUnlocked && !canAccessTab(activeTab)) {
      setActiveTab('home');
    }
  }, [pinUnlocked, activeTab, isStaff, staffPerms, canAccessChat]);
  const [orderCount, setOrderCount] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [editOrderId, setEditOrderId] = useState<string | null>(null);
  const [initialBillOrder, setInitialBillOrder] = useState<any | null>(null);
  const [addResetTrigger, setAddResetTrigger] = useState(0);
  const [preSelectedAgentId, setPreSelectedAgentId] = useState<string | null>(null);
  const [appReady, setAppReady] = useState(false);
  const [globalPendingNotifyCount, setGlobalPendingNotifyCount] = useState(0);
  const [globalPendingOrderCount, setGlobalPendingOrderCount] = useState(0);
  const [globalSentCount, setGlobalSentCount] = useState(0);
  const [globalStarredCount, setGlobalStarredCount] = useState(0);
  const [globalArrivedCount, setGlobalArrivedCount] = useState(0);
  const [globalReadyToShipCount, setGlobalReadyToShipCount] = useState(0);
  const [showOrderAlerts, setShowOrderAlerts] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('showOrderListAlerts');
      if (saved !== null) return saved === 'true';
    }
    return true;
  });
  const toggleOrderAlerts = () => {
    setShowOrderAlerts((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('showOrderListAlerts', String(next));
      }
      return next;
    });
  };
  const hasAnyOrderAlerts =
    globalReadyToShipCount > 0 ||
    globalPendingNotifyCount > 0 ||
    globalPendingOrderCount > 0 ||
    globalStarredCount > 0 ||
    globalSentCount > 0 ||
    globalArrivedCount > 0;
  const [globalPendingFilter, setGlobalPendingFilter] = useState<{ filter: string; ts: number } | undefined>(undefined);
  const [globalSearch, setGlobalSearch] = useState<{ query: string; ts: number } | undefined>(undefined);
  const [globalAnnouncement, setGlobalAnnouncement] = useState<string | null>(null);
  const [dismissedAnnouncement, setDismissedAnnouncement] = useState<string | null>(null);
  const [scrollPositions, setScrollPositions] = useState<Record<string, number>>({});
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isInsideMobileChat, setIsInsideMobileChat] = useState(false);
  const [showChatComingSoon, setShowChatComingSoon] = useState(false);
  const [showSecurityUpgradeModal, setShowSecurityUpgradeModal] = useState(false);

  // Prompt legacy shop accounts (both Admin & customer shops missing Gmail/owner name) smoothly after unlock
  useEffect(() => {
    if (typeof window === 'undefined' || !pinUnlocked || !currentUser) return;
    if (!needsAccountSecurityUpgrade(currentUser)) {
      setShowSecurityUpgradeModal(false);
      return;
    }
    const snoozeKey = `security_upgrade_snoozed_${currentUser.shopSlug}`;
    if (sessionStorage.getItem(snoozeKey) === '1') return;
    const timer = window.setTimeout(() => {
      setShowSecurityUpgradeModal(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [pinUnlocked, currentUser]);

  // Allow opening the upgrade modal on demand from Settings -> Account Profile
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenUpgrade = () => setShowSecurityUpgradeModal(true);
    window.addEventListener('open_account_security_upgrade', onOpenUpgrade);
    return () => window.removeEventListener('open_account_security_upgrade', onOpenUpgrade);
  }, []);
  const [globalUnreadChatCount, setGlobalUnreadChatCount] = useState(0);
  const [fbChatError, setFbChatError] = useState(false);
  const [pendingExternalConvoId, setPendingExternalConvoId] = useState<string | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const knownShippingSnapRef = React.useRef<Map<string, string>>(new Map());
  const knownCustomerItemsSnapRef = React.useRef<Map<string, string>>(new Map());
  const editOrderIdRef = React.useRef<string | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, []);

  useEffect(() => {
    editOrderIdRef.current = editOrderId;
  }, [editOrderId]);

  const isScrollableMainTab =
    activeTab !== 'home' && activeTab !== 'chat' && activeTab !== 'settings';

  const handleMainScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!isScrollableMainTab) return;
      const nextShow = e.currentTarget.scrollTop > 360;
      setShowScrollTop((prev) => (prev === nextShow ? prev : nextShow));
    },
    [isScrollableMainTab]
  );

  useEffect(() => {
    const sync = () => {
      const top = scrollContainerRef.current?.scrollTop || 0;
      setShowScrollTop(isScrollableMainTab && top > 360);
    };
    const raf = window.requestAnimationFrame(sync);
    const timer = window.setTimeout(sync, 90);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [activeTab, isScrollableMainTab]);

  const handleScrollToTop = React.useCallback(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setScrollPositions((prev) => ({ ...prev, [activeTab]: 0 }));
    setShowScrollTop(false);
  }, [activeTab]);

  // Handle deep-link query params (?tab=chat&convoId=...) and Service Worker notification clicks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qTab = params.get('tab') as TabType | null;
    const qConvoId = params.get('convoId');
    if (qConvoId) {
      if (CHAT_COMING_SOON) {
        setShowChatComingSoon(true);
      } else {
        setActiveTab('chat');
        setPendingExternalConvoId(qConvoId);
      }
    } else if (qTab && navConfig.some((n) => n.id === qTab)) {
      if (qTab === 'chat' && CHAT_COMING_SOON) {
        setShowChatComingSoon(true);
      } else {
        setActiveTab(qTab);
      }
    }

    if ('serviceWorker' in navigator) {
      const handleSwNavigation = (event: MessageEvent) => {
        const d = event.data;
        if (!d) return;
        if ((d.type === 'SELECT_CONVERSATION' || d.type === 'NOTIFICATION_CLICK') && d.convoId) {
          if (CHAT_COMING_SOON) {
            setShowChatComingSoon(true);
          } else {
            setActiveTab('chat');
            setPendingExternalConvoId(d.convoId);
          }
        } else if (d.type === 'NOTIFICATION_CLICK' && d.tab) {
          if (d.tab === 'chat' && CHAT_COMING_SOON) {
            setShowChatComingSoon(true);
            return;
          }
          setActiveTab(d.tab as TabType);
          if (d.search) {
            setGlobalSearch({ query: d.search, ts: Date.now() });
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwNavigation);
      return () => navigator.serviceWorker.removeEventListener('message', handleSwNavigation);
    }
  }, []);

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const getVisibleHeight = () =>
      window.visualViewport
        ? Math.min(window.innerHeight, window.visualViewport.height)
        : window.innerHeight;

    let lastWidth = window.innerWidth;
    let baseHeight = getVisibleHeight();

    const checkKeyboard = () => {
      const curWidth = window.innerWidth;
      const curHeight = getVisibleHeight();

      // Reset baseline on orientation / viewport width change
      if (Math.abs(curWidth - lastWidth) > 50) {
        lastWidth = curWidth;
        baseHeight = curHeight;
        setIsKeyboardOpen(false);
        return;
      }

      // Track tallest visible height (e.g. when browser URL bar hides)
      if (curHeight > baseHeight) {
        baseHeight = curHeight;
      }

      const shrunkBy = baseHeight - curHeight;
      const vvDiff = window.visualViewport
        ? window.innerHeight - window.visualViewport.height
        : 0;
      const keyboardHeight = Math.max(shrunkBy, vvDiff);

      // Show/hide strictly based on whether the soft keyboard is actually open
      if (keyboardHeight > 130) {
        setIsKeyboardOpen(true);
      } else if (keyboardHeight < 80) {
        setIsKeyboardOpen(false);
      }
    };

    const handleFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA')) {
          setIsKeyboardOpen(false);
        } else {
          checkKeyboard();
        }
      }, 120);
    };

    window.addEventListener('resize', checkKeyboard);
    window.visualViewport?.addEventListener('resize', checkKeyboard);
    window.addEventListener('focusout', handleFocusOut);

    return () => {
      window.removeEventListener('resize', checkKeyboard);
      window.visualViewport?.removeEventListener('resize', checkKeyboard);
      window.removeEventListener('focusout', handleFocusOut);
    };
  }, []);
  const isSuperAdminOrigin = Boolean(
    currentUser &&
      !currentUser.isStaff &&
      (currentUser.shopSlug === 'namfon' ||
        currentUser.phone === '2055796816' ||
        currentUser.superAdminOriginPhone === '2055796816')
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && currentUser) {
      const isNamfon = currentUser.shopSlug === 'namfon' || (!currentUser.isStaff && currentUser.phone === '2055796816');
      const ownerPhoneRaw = currentUser.isStaff ? (currentUser.ownerPhone || '') : currentUser.phone;
      if (isNamfon) {
        localStorage.setItem('shopPhone', '020 5579 6816');
      } else if (ownerPhoneRaw) {
        localStorage.setItem('shopPhone', formatPhoneWithZero(ownerPhoneRaw));
      }
      if (currentUser.shopName) localStorage.setItem('shopName', currentUser.shopName);
      if (currentUser.shopSlug) localStorage.setItem('shopSlug', currentUser.shopSlug);
      if (!isSuperAdminOrigin) {
        localStorage.removeItem('superAdminOriginPhone');
      }
    }
  }, [currentUser, isSuperAdminOrigin]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleShopProfileUpdated = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          shopSlug?: string;
          phone?: string;
          shopPhone?: string;
          shopName?: string;
        }>
      ).detail;
      if (!detail) return;
      setCurrentUser((prev) => {
        if (!prev) return prev;
        if (detail.shopSlug && prev.shopSlug && detail.shopSlug.toLowerCase() !== prev.shopSlug.toLowerCase()) {
          return prev;
        }
        const nextPhone = !prev.isStaff && detail.phone ? detail.phone : prev.phone;
        const nextName = detail.shopName ? detail.shopName : prev.shopName;
        if (nextPhone === prev.phone && nextName === prev.shopName) return prev;
        return { ...prev, phone: nextPhone, shopName: nextName };
      });
    };
    window.addEventListener('shop_profile_updated', handleShopProfileUpdated);
    return () => {
      window.removeEventListener('shop_profile_updated', handleShopProfileUpdated);
    };
  }, []);

  const activeSlug =
    currentUser?.shopSlug ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopSlug') : '') ||
    '';
  const activeShopName =
    currentUser?.shopName ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') ||
    'ຮ້ານຄ້າ';

  const isImpersonatingSubShop = isSuperAdminOrigin && Boolean(activeSlug) && activeSlug !== 'namfon';

  const handleReturnToPrimaryAdmin = () => {
    returnToPrimaryAdmin();
  };

  // Restore saved session BEFORE setting appReady so PhoneAuth never flashes on startup
  useEffect(() => {
    let cancelled = false;
    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const forceLoginParam = urlParams?.get('login') === '1';
    const requestedShopSlug = (urlParams?.get('shop') || '').trim().toLowerCase();

    if (typeof window !== 'undefined' && (forceLoginParam || requestedShopSlug)) {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('login');
        cleanUrl.searchParams.delete('shop');
        window.history.replaceState({}, document.title, cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      } catch {}
    }

    const savedAccount = restoreSavedSessionFromStorage();
    const isMismatchedShop = Boolean(
      savedAccount &&
        (forceLoginParam ||
          (requestedShopSlug && savedAccount.shopSlug.toLowerCase() !== requestedShopSlug))
    );

    if (isMismatchedShop) {
      // Never auto-enter Admin or another shop when opening an explicit login/shop link
      logoutAdmin(false);
    } else if (savedAccount) {
      setCurrentUser(savedAccount);
      setPinUnlocked(true);
      verifyExistingAdminSession()
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            logoutAdmin();
            return;
          }
          if (res.account) {
            applySessionToStorage(res.account);
            setCurrentUser(res.account);
          }
        })
        .catch(() => {});
    }
    setAppReady(true);
    return () => {
      cancelled = true;
    };
  }, []);

  // Lightweight count-only query — does NOT download all documents
  // Refreshes every 60 seconds so badge stays reasonably up to date
  useEffect(() => {
    // DO NOT block the UI waiting for Firebase. 
    // In areas with poor connection, getCountFromServer can hang for 10+ seconds.
    if (!pinUnlocked) return;
    
    let cancelled = false;
    let latestShopOrders: any[] = [];
    let latestDelayMins =
      typeof window !== 'undefined' ? parseInt(localStorage.getItem('notifyDelay') || '0', 10) || 0 : 0;

    const recomputeBadgeCounts = () => {
      if (cancelled) return;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStartMs = today.getTime();
      const delayMins = latestDelayMins;
      const notifyCutoffMs = delayMins > 0 ? Date.now() - delayMins * 60 * 1000 : Infinity;
      const isArr = (s?: string) => s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ' || s === 'ของมาถึงแล้ว';
      const closedStatuses = new Set(['ກຽມສົ່ງເຄື່ອງ', 'ສົ່ງເຄື່ອງແລ້ວ', 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ຍົກເລີກອໍເດີ', 'ແຈ້ງລູກຄ້າແລ້ວ']);
      const sentStatuses = new Set(['ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ']);

      let todayCount = 0;
      let pendingNotifyCount = 0;
      let pendingOrdersCount = 0;
      let arrivedOrdersCount = 0;
      let readyToShipCount = 0;
      let sentCount = 0;
      let starredCount = 0;

      for (const o of latestShopOrders) {
        if (o.status !== 'ຍົກເລີກອໍເດີ' && !knownShippingSnapRef.current.has(o.id)) {
          const snap = `${o.transport || ''}|${o.village || ''}|${o.district || ''}|${o.province || ''}`;
          knownShippingSnapRef.current.set(o.id, snap);
          knownCustomerItemsSnapRef.current.set(o.id, getCustomerItemsTag(o.notes));
        }
        if (o.status !== 'ຍົກເລີກອໍເດີ' && o.created_at && new Date(o.created_at).getTime() >= todayStartMs) {
          todayCount++;
        }
        if (o.status !== 'ຍົກເລີກອໍເດີ' && o.notes && String(o.notes).includes('#STARRED#')) {
          starredCount++;
        }
        if (sentStatuses.has(o.status)) {
          sentCount++;
        }
        if (o.status === 'ສົ່ງບິນແລ້ວ') {
          const updatedMs = o.status_updated_at ? new Date(o.status_updated_at).getTime() : 0;
          if (delayMins <= 0 || updatedMs <= notifyCutoffMs) {
            pendingNotifyCount++;
          }
        }
        if (o.status !== 'ຍົກເລີກອໍເດີ') {
          const items = o.items || [];
          if (o.status === 'ກຽມສົ່ງເຄື່ອງ' || items.some((i: any) => i?.status === 'ກຽມສົ່ງເຄື່ອງ')) {
            readyToShipCount++;
          }
          if (items.some((i: any) => !i.status || i.status === 'ຮັບອໍເດີແລ້ວ')) {
            pendingOrdersCount++;
          }

          if (!closedStatuses.has(o.status)) {
            const activeItems = items.filter((it: any) => it && it.status !== 'ຍົກເລີກອໍເດີ');
            if (activeItems.length > 0) {
              if (activeItems.every((it: any) => isArr(it.status))) {
                arrivedOrdersCount++;
              } else if (isArr(o.status) && activeItems.every((it: any) => !it.status || isArr(it.status))) {
                arrivedOrdersCount++;
              }
            } else if (isArr(o.status)) {
              arrivedOrdersCount++;
            }
          }
        }
      }

      setOrderCount(todayCount);
      setGlobalPendingNotifyCount(pendingNotifyCount);
      setGlobalPendingOrderCount(pendingOrdersCount);
      setGlobalArrivedCount(arrivedOrdersCount);
      setGlobalReadyToShipCount(readyToShipCount);
      setGlobalSentCount(sentCount);
      setGlobalStarredCount(starredCount);
    };

    // Load shop notifyDelay settings + announcement once on mount/shop change (not on every order tick)
    const loadShopMeta = async () => {
      try {
        const curShop = (typeof window !== 'undefined' ? (getCurrentShopSlug() || 'namfon') : 'namfon').toLowerCase();
        const shopSettingKey = curShop === 'namfon' ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${curShop}___`;
        const annTitleKey = curShop === 'namfon' ? '___SHOP_ANNOUNCEMENT___' : `___SHOP_ANNOUNCEMENT_${curShop}___`;

        const [settingRes, annRes] = await Promise.all([
          supabase.from('notes').select('content').eq('title', shopSettingKey).maybeSingle(),
          supabase.from('notes').select('content').eq('title', annTitleKey).maybeSingle(),
        ]);

        let noteData = settingRes.data;
        if (!noteData && shopSettingKey !== '___SYSTEM_SETTINGS___') {
          const fallback = await supabase.from('notes').select('content').eq('title', '___SYSTEM_SETTINGS___').maybeSingle();
          noteData = fallback.data;
        }
        if (noteData?.content) {
          try {
            const settings = JSON.parse(noteData.content);
            if (settings.notifyDelay !== undefined) {
              latestDelayMins = parseInt(settings.notifyDelay, 10) || 0;
              if (typeof window !== 'undefined') localStorage.setItem('notifyDelay', String(latestDelayMins));
            }
            if (settings.notifyMessageTemplate) {
              if (typeof window !== 'undefined') localStorage.setItem('notifyMessageTemplate', settings.notifyMessageTemplate);
            }
          } catch {}
        }
        if (!cancelled) {
          setGlobalAnnouncement(annRes.data?.content || null);
          if (latestShopOrders.length > 0) recomputeBadgeCounts();
        }
      } catch {}
    };

    const fetchCount = async (cacheTtlMs = 0) => {
      try {
        // Single shop-scoped fetch aligns badge counts + shipping snapshots with OrderList without redundant full-table polling
        const { data: rawAllOrders, error: allErr } = await fetchAllOrders({
          select: 'id, status, status_updated_at, created_at, items, notes, ordered_by, shop_id, transport, village, district, province',
          ...(cacheTtlMs > 0 ? { cacheTtlMs } : {}),
        });

        if (!allErr && !cancelled && rawAllOrders) {
          latestShopOrders = filterOrdersForCurrentShop(rawAllOrders);
          recomputeBadgeCounts();
        }
      } catch (err) {
        console.error("Error fetching order counts:", err);
      }
    };

    let lastFetchAt = Date.now();
    let fetchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const triggerFetchCount = (cacheTtlMs = 0) => {
      if (cancelled) return;
      lastFetchAt = Date.now();
      void fetchCount(cacheTtlMs);
    };
    const scheduleFetchCount = (delayMs = 500) => {
      if (cancelled) return;
      if (fetchDebounceTimer) clearTimeout(fetchDebounceTimer);
      fetchDebounceTimer = setTimeout(() => {
        fetchDebounceTimer = null;
        triggerFetchCount(0);
      }, delayMs);
    };

    void loadShopMeta();
    triggerFetchCount(15_000);

    // Every 60s recompute time-based notify badges purely in memory (0 DB queries!);
    // only perform a fallback network resync if >= 10 minutes elapsed without any realtime sync.
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastFetchAt >= 600_000) {
        triggerFetchCount(0);
      } else {
        recomputeBadgeCounts();
      }
    }, 60_000);
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchAt >= 120_000) {
        triggerFetchCount(0);
      }
    };
    const handleOnlineRefresh = () => {
      triggerFetchCount(0);
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    window.addEventListener('online', handleOnlineRefresh);

    const showSystemAlert = async (title: string, body: string, targetTab: TabType, search?: string) => {
      if (typeof window === 'undefined') return;
      if ('Notification' in window && Notification.permission === 'granted') {
        const targetUrl = `${window.location.origin}/?tab=${targetTab}` + (search ? `&search=${encodeURIComponent(search)}` : '');
        if ('serviceWorker' in navigator) {
          try {
            const reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<null>((r) => setTimeout(() => r(null), 1200)),
            ]);
            if (reg && 'showNotification' in reg) {
              await reg.showNotification(title, {
                body,
                icon: '/icon-192.png',
                badge: '/icon.png',
                tag: `sys-${Date.now()}`,
                vibrate: [200, 100, 200],
                data: { url: targetUrl, tab: targetTab, search },
              } as any);
              return;
            }
          } catch {}
        }
        try {
          const n = new Notification(title, { body, icon: '/icon-192.png' });
          n.onclick = () => {
            window.focus();
            setActiveTab(targetTab);
            if (search) setGlobalSearch({ query: search, ts: Date.now() });
          };
        } catch {}
      }
    };

    const playNotificationSound = () => {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        // Pleasant double-ding sound
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.15); // E5
        
        gainNode.gain.setValueAtTime(0, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.4);
      } catch (e) {
        console.error('Audio play failed', e);
      }
    };

    const notifyAdminOrderAction = (title: string, body: string, custName: string) => {
      playNotificationSound();
      showSystemAlert(title, body, 'list', custName);
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title,
        text: body,
        timer: 6000,
        timerProgressBar: true,
        showConfirmButton: false,
        didOpen: (toast) => {
          toast.addEventListener('click', () => {
            setActiveTab('list');
            setGlobalSearch({ query: custName, ts: Date.now() });
            Swal.close();
          });
        },
      });
    };

    const subOrders = supabase.channel('page_orders_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
        if (cancelled) return;
        scheduleFetchCount(500);

        if (payload.eventType === 'UPDATE' && payload.new) {
          const row = payload.new as any;
          if (!isOrderForCurrentShop(row)) return;
          const newSnap = `${row.transport || ''}|${row.village || ''}|${row.district || ''}|${row.province || ''}`;
          const prevSnap = knownShippingSnapRef.current.get(row.id);
          knownShippingSnapRef.current.set(row.id, newSnap);

          const newCustItemsTag = getCustomerItemsTag(row.notes);
          const prevCustItemsTag = knownCustomerItemsSnapRef.current.get(row.id);
          knownCustomerItemsSnapRef.current.set(row.id, newCustItemsTag);

          // Notify admin if customer just submitted/updated complete shipping info via /shipping link!
          if (
            prevSnap !== undefined &&
            prevSnap !== newSnap &&
            row.transport &&
            row.village &&
            row.province &&
            editOrderIdRef.current !== row.id
          ) {
            const custName = row.customer_name || 'ລູກຄ້າ';
            const addrSummary = `${row.transport} • ${row.village}, ${row.district || ''}, ${row.province}`;
            notifyAdminOrderAction(`📍 ${custName} ຕື່ມທີ່ຢູ່ຈັດສົ່ງແລ້ວ!`, addrSummary, custName);
          }

          // Notify admin if customer just submitted product items via /order-items link!
          if (
            prevCustItemsTag !== undefined &&
            newCustItemsTag &&
            prevCustItemsTag !== newCustItemsTag &&
            editOrderIdRef.current !== row.id
          ) {
            const custName = row.customer_name || 'ລູກຄ້າ';
            const itemCount = getCustomerItemsCountFromNotes(row.notes) || (Array.isArray(row.items) ? row.items.length : 0);
            const summary = itemCount > 0
              ? `ສົ່ງລາຍການສິນຄ້າເຂົ້າອໍເດີ ${itemCount} ລາຍການ (ກົດເພື່ອໃສ່ລາຄາ/ຕົ້ນທຶນ)`
              : 'ອັບເດດລາຍການສິນຄ້າຜ່ານລິ້ງແລ້ວ';
            notifyAdminOrderAction(`🛍️ ${custName} ເພີ່ມສິນຄ້າແລ້ວ!`, summary, custName);
          }
        } else if (payload.eventType === 'INSERT' && payload.new) {
          const row = payload.new as any;
          if (isOrderForCurrentShop(row)) {
            const snap = `${row.transport || ''}|${row.village || ''}|${row.district || ''}|${row.province || ''}`;
            knownShippingSnapRef.current.set(row.id, snap);
            knownCustomerItemsSnapRef.current.set(row.id, getCustomerItemsTag(row.notes));
          }
        }
      })
      .subscribe();

    const sfClient = supabaseStorefront || supabase;
    const subStorefrontOrders = sfClient.channel('page_storefront_orders_alert')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'storefront_orders' }, (payload) => {
        if (cancelled || !payload.new) return;
        const sfOrder = payload.new as any;
        const curShop = (getCurrentShopSlug() || 'namfon').toLowerCase();
        const orderShop = String(sfOrder.shop_id || 'namfon').toLowerCase();
        if (orderShop !== curShop) return;

        playNotificationSound();
        const custName = sfOrder.customer_name || 'ລູກຄ້າໜ້າຮ້ານ';
        const totalStr = sfOrder.total_amount ? `${Number(sfOrder.total_amount).toLocaleString()} ₭` : '';
        showSystemAlert(
          `🛒 ມີອໍເດີໃໝ່ຈາກໜ້າຮ້ານ!`,
          `${custName} ${totalStr ? '• ' + totalStr : ''}`,
          'home'
        );
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'info',
          title: `🛒 ອໍເດີໃໝ່ຈາກໜ້າຮ້ານ: ${custName}`,
          text: totalStr ? `ຍອດສັ່ງຊື້: ${totalStr}` : 'ກວດສອບລາຍການສັ່ງຊື້ຈາກໜ້າຮ້ານ',
          timer: 7000,
          timerProgressBar: true,
          showConfirmButton: false,
        });
      })
      .subscribe();

    const subNotes = supabase.channel('global_announcements')
      .on('broadcast', { event: 'new_announcement' }, (payload) => {
        if (!cancelled) {
          const newContent = payload.payload?.content;
          setGlobalAnnouncement(newContent || null);
          setDismissedAnnouncement(null); // Reset dismiss state so they see the new announcement
          if (newContent) {
            playNotificationSound();
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, (payload) => {
        const curShop = (typeof window !== 'undefined' ? (getCurrentShopSlug() || 'namfon') : 'namfon').toLowerCase();
        const expectedTitle = curShop === 'namfon' ? '___SHOP_ANNOUNCEMENT___' : `___SHOP_ANNOUNCEMENT_${curShop}___`;
        if (!cancelled && payload.new && (payload.new as any).title === expectedTitle) {
          const newContent = (payload.new as any).content;
          setGlobalAnnouncement(newContent || null);
          setDismissedAnnouncement(null);
        }
      })
      .subscribe();

    const handleLocalUpdate = (e: any) => {
      // Optimistic updates for real-time feel before network request finishes
      const delayStr = typeof window !== 'undefined' ? localStorage.getItem('notifyDelay') : '0';
      const delayMins = parseInt(delayStr || '0', 10);
      
      if (e.detail) {
        if (e.detail.type === 'status_update') {
          if (e.detail.isStarUpdate) {
            setGlobalStarredCount(p => Math.max(0, p + (e.detail.newStarred ? 1 : -1)));
            return;
          }
          if (delayMins === 0) {
            if (e.detail.newStatus === 'ສົ່ງບິນແລ້ວ' && e.detail.oldStatus !== 'ສົ່ງບິນແລ້ວ') {
              setGlobalPendingNotifyCount(p => p + 1);
            } else if (e.detail.oldStatus === 'ສົ່ງບິນແລ້ວ' && e.detail.newStatus !== 'ສົ່ງບິນແລ້ວ') {
              setGlobalPendingNotifyCount(p => Math.max(0, p - 1));
            }
          }
          
          if (e.detail.newStatus === 'ຮັບອໍເດີແລ້ວ' && e.detail.oldStatus !== 'ຮັບອໍເດີແລ້ວ') {
            setGlobalPendingOrderCount(p => p + 1);
          } else if (e.detail.oldStatus === 'ຮັບອໍເດີແລ້ວ' && e.detail.newStatus !== 'ຮັບອໍເດີແລ້ວ') {
            setGlobalPendingOrderCount(p => Math.max(0, p - 1));
          }
          const isSent = (s: string) => s === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || s === 'ສົ່ງເຄື່ອງແລ້ວ';
          if (isSent(e.detail.newStatus) && !isSent(e.detail.oldStatus)) {
            setGlobalSentCount(p => p + 1);
          } else if (isSent(e.detail.oldStatus) && !isSent(e.detail.newStatus)) {
            setGlobalSentCount(p => Math.max(0, p - 1));
          }

          const isArr = (s: string) => s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ' || s === 'ของมาถึงแล้ว';
          if (isArr(e.detail.newStatus) && !isArr(e.detail.oldStatus)) {
            setGlobalArrivedCount(p => p + 1);
          } else if (isArr(e.detail.oldStatus) && !isArr(e.detail.newStatus)) {
            setGlobalArrivedCount(p => Math.max(0, p - 1));
          }
          if (e.detail.newStatus === 'ກຽມສົ່ງເຄື່ອງ' && e.detail.oldStatus !== 'ກຽມສົ່ງເຄື່ອງ') {
            setGlobalReadyToShipCount(p => p + 1);
          } else if (e.detail.oldStatus === 'ກຽມສົ່ງເຄື່ອງ' && e.detail.newStatus !== 'ກຽມສົ່ງເຄື່ອງ') {
            setGlobalReadyToShipCount(p => Math.max(0, p - 1));
          }
        }
        if (e.detail.type === 'new_order') {
          if (delayMins === 0 && e.detail.status === 'ສົ່ງບິນແລ້ວ') {
            setGlobalPendingNotifyCount(p => p + 1);
          } else if (e.detail.status === 'ຮັບອໍເດີແລ້ວ') {
            setGlobalPendingOrderCount(p => p + 1);
          } else if (e.detail.status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || e.detail.status === 'ສົ່ງເຄື່ອງແລ້ວ') {
            setGlobalSentCount(p => p + 1);
          }
          if (e.detail.status === 'ເຄື່ອງມາຮອດແລ້ວ' || e.detail.status === 'ຂອງມາຮອດແລ້ວ') {
            setGlobalArrivedCount(p => p + 1);
          }
          if (e.detail.status === 'ກຽມສົ່ງເຄື່ອງ') {
            setGlobalReadyToShipCount(p => p + 1);
          }
        }
        if (e.detail.type === 'delete_order') {
          if (delayMins === 0 && e.detail.status === 'ສົ່ງບິນແລ້ວ') {
            setGlobalPendingNotifyCount(p => Math.max(0, p - 1));
          } else if (e.detail.status === 'ຮັບອໍເດີແລ້ວ') {
            setGlobalPendingOrderCount(p => Math.max(0, p - 1));
          } else if (e.detail.status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || e.detail.status === 'ສົ່ງເຄື່ອງແລ້ວ') {
            setGlobalSentCount(p => Math.max(0, p - 1));
          }
          if (e.detail.status === 'ເຄື່ອງມາຮອດແລ້ວ' || e.detail.status === 'ຂອງມາຮອດແລ້ວ') {
            setGlobalArrivedCount(p => Math.max(0, p - 1));
          }
          if (e.detail.status === 'ກຽມສົ່ງເຄື່ອງ') {
            setGlobalReadyToShipCount(p => Math.max(0, p - 1));
          }
        }
      }

      // Quickly re-sync counts right after any local order/image/status mutation
      scheduleFetchCount(300);
    };
    
    const handleLocalAnnouncementUpdated = (e: any) => {
      if (e.detail !== undefined) {
        setGlobalAnnouncement(e.detail || null);
        if (!e.detail) setDismissedAnnouncement(null);
      }
    };

    window.addEventListener('local_order_updated', handleLocalUpdate as EventListener);
    window.addEventListener('local_announcement_updated', handleLocalAnnouncementUpdated);

    return () => { 
      cancelled = true; 
      clearInterval(interval); 
      if (fetchDebounceTimer) clearTimeout(fetchDebounceTimer);
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      window.removeEventListener('online', handleOnlineRefresh);
      supabase.removeChannel(subOrders);
      sfClient.removeChannel(subStorefrontOrders);
      supabase.removeChannel(subNotes);
      window.removeEventListener('local_order_updated', handleLocalUpdate);
      window.removeEventListener('local_announcement_updated', handleLocalAnnouncementUpdated);
    };
  }, [pinUnlocked, currentUser?.shopSlug]);

  const handleTabChange = (tab: TabType, search?: string, filter?: string, isEdit?: boolean) => {
    if (tab === 'chat' && CHAT_COMING_SOON) {
      setShowChatComingSoon(true);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
      return;
    }

    if (!canAccessTab(tab)) {
      setActiveTab('home');
      return;
    }

    if (typeof window !== 'undefined' && tab !== activeTab) {
      window.history.pushState({ tab }, '');
    }

    if (scrollContainerRef.current) {
      const currentScroll = scrollContainerRef.current.scrollTop;
      setScrollPositions(prev => ({ ...prev, [activeTab]: currentScroll }));
    }

    setActiveTab(tab);
    if (tab !== 'chat') {
      setIsInsideMobileChat(false);
    }
    
    setTimeout(() => {
      if (scrollContainerRef.current) {
        setScrollPositions(prev => {
          if (search || filter) {
             scrollContainerRef.current!.scrollTop = 0;
             return { ...prev, [tab]: 0 };
          } else {
             scrollContainerRef.current!.scrollTop = prev[tab] || 0;
             return prev;
          }
        });
      }
    }, 10);
    
    if (search) {
      setGlobalSearch({ query: search, ts: Date.now() });
    } else {
      setGlobalSearch(undefined);
    }
    
    if (filter) {
      setGlobalPendingFilter({ filter, ts: Date.now() });
    } else {
      setGlobalPendingFilter(undefined);
    }

    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    if (tab === 'add' && !isEdit) {
      setEditOrderId(null);
      setAddResetTrigger(prev => prev + 1); // Clear edit ID when explicitly clicking 'Add'
    }
  };

  const handleEditOrder = (id: string) => {
    setEditOrderId(id);
    handleTabChange('add', undefined, undefined, true);
  };

  // Mobile Phone Hardware / Gesture Back Button Handling between Tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!window.history.state) {
      window.history.replaceState({ tab: activeTab }, '');
    }

    const handleAppPopState = (e: PopStateEvent) => {
      // If a modal or drill-down history view already handled this Back press, do NOT switch tabs
      if (wasPopHandledByBackStack()) {
        return;
      }

      // If mobile chat was open, ChatInbox will pop back to conversation list,
      // so keep user on 'chat' tab and unset the isInsideMobileChat flag
      if (isInsideMobileChat) {
        setIsInsideMobileChat(false);
        return;
      }

      if (e.state && e.state.tab) {
        setActiveTab(e.state.tab);
        if (e.state.tab !== 'chat') {
          setIsInsideMobileChat(false);
        }
      } else if (!e.state?.mobileChat) {
        setActiveTab('home');
      }
    };

    window.addEventListener('popstate', handleAppPopState);
    return () => window.removeEventListener('popstate', handleAppPopState);
  }, [activeTab, isInsideMobileChat]);

  const handleAuthUnlocked = React.useCallback((account: UserAccount) => {
    setCurrentUser(account);
    setPinUnlocked(true);
  }, []);

  // Show skeleton until Firebase responds (avoids blank white screen)
  if (!appReady) return <AppSkeleton />;

  // Show Phone Auth if not yet authenticated
  if (!pinUnlocked) {
    return <PhoneAuth onUnlocked={handleAuthUnlocked} />;
  }


  const bottomNavItems: { id: TabType; label: string; icon: string }[] = [
    { id: 'home', label: 'ໜ້າຫຼັກ', icon: 'home' },
    { id: 'list', label: 'ລາຍການ', icon: 'list' },
    ...(canAccessChat
      ? CHAT_COMING_SOON
        ? [{ id: 'notes' as TabType, label: 'ຕອບລູກຄ້າ', icon: 'notes' }]
        : [{ id: 'chat' as TabType, label: 'ແຊັດລວມ', icon: 'chat' }]
      : staffPerms.canManageExpenses
      ? [{ id: 'expenses' as TabType, label: 'ລາຍຈ່າຍ', icon: 'expenses' }]
      : [{ id: 'notes' as TabType, label: 'ຕອບລູກຄ້າ', icon: 'notes' }]),
    { id: 'bills', label: 'ປຣິ້ນບິນ', icon: 'bills' },
  ];

  return (
    <div className="relative w-full max-w-full h-[100dvh] overflow-hidden font-lao text-slate-800 dark:text-slate-100 flex selection:bg-teal-100 dark:selection:bg-teal-900/50 selection:text-teal-900 dark:selection:text-teal-100 transition-colors duration-300">
      {/* Decorative Orbs handled in layout.tsx */}

      {/* Notification Pills moved to Header */}

      {/* ─── MOBILE OVERLAY BACKDROP ───────────────────────────────────── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ─── SIDEBAR ────────────────────────────────────────────────────── */}
      <aside
        onMouseEnter={() => { if (window.innerWidth >= 1024) setSidebarExpanded(true); }}
        onMouseLeave={() => { if (window.innerWidth >= 1024) setSidebarExpanded(false); }}
        className={`
          fixed lg:sticky inset-y-0 left-0 top-0 lg:h-[100dvh]
          ${sidebarExpanded ? 'w-[280px]' : 'w-[280px] lg:w-[88px]'}
          bg-white dark:bg-[#0f182c] lg:bg-white/95 lg:dark:bg-[#0f182c]/95 lg:backdrop-blur-2xl border-r border-slate-200/50 dark:border-white/14 lg:my-4 lg:ml-4 lg:rounded-[30px]
          shadow-[0_10px_40px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_14px_44px_rgba(0,0,0,0.55)]
          flex flex-col z-40 transition-[width,transform,margin,border-radius] duration-400 ease-[cubic-bezier(0.16,1,0.3,1)]
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        <div className={`py-8 transition-all duration-300 ${!sidebarExpanded ? 'px-8 lg:px-2 flex lg:justify-center' : 'px-8'}`}>
          <div className="flex items-center gap-3">
            <div className="relative w-11 h-11 shrink-0 rounded-[20px] bg-gradient-to-tr from-[var(--primary)] via-[var(--secondary)] to-[var(--accent)] flex items-center justify-center shadow-lg shadow-teal-500/30 overflow-hidden">
              <img src="/logo.png" alt="PreOrder Logo" className="w-full h-full object-cover" />
              <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 border-2 border-white dark:border-slate-900 rounded-full" />
            </div>
            <div className={`whitespace-nowrap overflow-hidden transition-[width,opacity] duration-300 ${!sidebarExpanded ? 'lg:w-0 lg:opacity-0' : 'w-[150px] opacity-100'}`}>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight leading-none">
                PreOrder
              </h1>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                Premium Order System
              </p>
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-1.5 flex-1 px-4 py-2 overflow-y-auto no-scrollbar overflow-x-hidden">
          <p className={`px-4 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2 whitespace-nowrap transition-opacity duration-300 ${!sidebarExpanded ? 'lg:opacity-0' : 'opacity-100'}`}>
            ເມນູຫຼັກ
          </p>
          {navConfig.filter((item) => canAccessTab(item.id)).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleTabChange(item.id)}
                title={!sidebarExpanded ? item.label : undefined}
                className={`group relative flex items-center gap-3.5 px-4 py-3 rounded-[20px] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]
                  ${
                    isActive
                      ? 'bg-gradient-to-r from-[var(--primary)] to-[var(--secondary)] shadow-md shadow-teal-600/25 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_8px_20px_-4px_rgba(20,184,166,0.45)] text-white scale-[1.02]'
                      : 'text-slate-500 dark:text-slate-300/85 hover:bg-white/80 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white hover:shadow-sm'
                  }
                  ${!sidebarExpanded ? 'lg:justify-center lg:px-0' : ''}`}
              >
                <Icon
                  name={item.icon}
                  className={`w-5 h-5 transition-transform duration-300 shrink-0 ${isActive ? 'scale-110' : 'group-hover:scale-110'}`}
                />
                <span className={`text-[15px] font-medium tracking-wide whitespace-nowrap overflow-hidden transition-[width,opacity] duration-300 ${isActive ? 'font-semibold' : ''} ${!sidebarExpanded ? 'lg:w-0 lg:opacity-0' : 'lg:w-[130px] lg:opacity-100 text-left'}`}>
                  {item.label}
                </span>
                {item.id === 'list' && orderCount > 0 && (
                  <span
                    className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full transition-all duration-300 ${!sidebarExpanded ? 'lg:hidden' : ''} ${
                      isActive
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-200/50 dark:border-teal-500/30'
                    }`}
                  >
                    {orderCount}
                  </span>
                )}
                {item.id === 'chat' && CHAT_COMING_SOON && (
                  <span
                    className={`ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 ${!sidebarExpanded ? 'lg:hidden' : ''}`}
                  >
                    ໄວໆນີ້
                  </span>
                )}
                {item.id === 'bills' && globalReadyToShipCount > 0 && (
                  <span
                    className={`ml-auto text-[11px] font-black px-2 py-0.5 rounded-full transition-all duration-300 ${!sidebarExpanded ? 'lg:hidden' : ''} ${
                      isActive
                        ? 'bg-white text-rose-600'
                        : 'bg-rose-500 text-white shadow-xs'
                    }`}
                  >
                    {globalReadyToShipCount > 99 ? '99+' : globalReadyToShipCount}
                  </span>
                )}
                {item.id === 'chat' && !CHAT_COMING_SOON && globalUnreadChatCount > 0 && (
                  <span
                    className={`ml-auto text-[11px] font-black px-2 py-0.5 rounded-full transition-all duration-300 ${!sidebarExpanded ? 'lg:hidden' : ''} ${
                      isActive
                        ? 'bg-white text-rose-600'
                        : 'bg-rose-500 text-white shadow-xs'
                    }`}
                  >
                    {globalUnreadChatCount > 99 ? '99+' : globalUnreadChatCount}
                  </span>
                )}
                {item.id === 'chat' && !CHAT_COMING_SOON && globalUnreadChatCount === 0 && fbChatError && (
                  <span
                    title="Facebook Token ໝົດອາຍຸ"
                    className={`ml-auto text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white animate-pulse ${!sidebarExpanded ? 'lg:hidden' : ''}`}
                  >
                    !
                  </span>
                )}
              </button>
            );
          })}
        </nav>



        {/* Quick return button in sidebar when impersonating */}
        {isImpersonatingSubShop && (
          <div className={`px-4 pb-2 ${!sidebarExpanded ? 'lg:px-2' : ''}`}>
            <button
              type="button"
              onClick={handleReturnToPrimaryAdmin}
              title="ກັບຄືນບັນຊີແອັດມິນຫຼັກ (ຮ້ານ ນໍ້າຝົນ)"
              className="w-full py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white text-xs font-black flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 active:scale-95 transition-all cursor-pointer ring-1 ring-white/20"
            >
              <span className="text-sm">👑</span>
              <span className={`whitespace-nowrap ${!sidebarExpanded ? 'lg:hidden' : ''}`}>
                ກັບຄືນບັນຊີແອັດມິນ
              </span>
            </button>
          </div>
        )}

        <div className={`p-4 mt-auto transition-all duration-300 ${!sidebarExpanded ? 'lg:px-2 lg:py-4' : 'p-4'}`}>
          <div className="flex items-center gap-2.5 p-2.5 rounded-[22px] bg-white/70 dark:bg-white/5 backdrop-blur-md border border-white/80 dark:border-white/10 shadow-sm">
            <div className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white text-xs font-bold shadow-xs">
              {isStaff ? (currentUser?.staffName?.trim().charAt(0).toUpperCase() || '👤') : '📱'}
            </div>
            <div className={`flex-1 min-w-0 overflow-hidden whitespace-nowrap transition-[width,opacity] duration-300 ${!sidebarExpanded ? 'lg:w-0 lg:opacity-0' : 'w-[120px] opacity-100'}`}>
              <p className="text-[13px] font-black text-slate-900 dark:text-white truncate">
                {isStaff
                  ? currentUser?.staffName || currentUser?.phone || 'ພະນັກງານ'
                  : currentUser?.phone || (typeof window !== 'undefined' ? localStorage.getItem('shopPhone') : '') || 'Admin'}
              </p>
              <p className="text-[11px] text-teal-600 dark:text-teal-400 font-bold truncate">
                {isStaff
                  ? `${STAFF_ROLE_META[currentUser?.staffRole || 'sales'].label} • @${currentUser?.shopSlug || 'shop'}`
                  : `@${currentUser?.shopSlug || (typeof window !== 'undefined' ? localStorage.getItem('shopSlug') : '') || 'namfon'}`}
              </p>
            </div>
            <button
              onClick={() => {
                if (confirm('ທ່ານຕ້ອງການອອກຈາກລະບົບ ຫຼື ປ່ຽນເບີໂທເຂົ້າສູ່ລະບົບບໍ່?')) {
                  logoutAdmin();
                }
              }}
              title="ອອກຈາກລະບົບ / ປ່ຽນເບີໂທ"
              className={`p-1.5 rounded-xl hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer shrink-0 ${!sidebarExpanded ? 'lg:hidden' : ''}`}
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* ─── MAIN CONTENT ────────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col w-full max-w-full h-[100dvh] relative z-10 min-w-0 overflow-hidden">
        {/* Super Admin switched-into-subshop banner */}
        {isImpersonatingSubShop && (
          <div className="sticky top-0 bg-gradient-to-r from-amber-500 via-orange-600 to-rose-600 text-white px-3 sm:px-6 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between shrink-0 shadow-lg z-50 border-b border-amber-300/40">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-white/20 backdrop-blur-xs text-base shrink-0 shadow-inner">
                👑
              </span>
              <div className="truncate text-xs sm:text-sm">
                <span className="text-amber-100 hidden sm:inline">ໂໝດຜູ້ດູແລລະບົບ: </span>
                ກຳລັງເຂົ້າເບິ່ງຮ້ານ <strong>{activeShopName}</strong> <span className="opacity-80 font-mono text-[11px]">(@{activeSlug})</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReturnToPrimaryAdmin}
              className="shrink-0 px-3 sm:px-4 py-1.5 rounded-xl bg-white text-orange-950 hover:bg-amber-50 active:scale-95 transition-all shadow-md cursor-pointer ml-2 flex items-center gap-1.5 font-black text-xs ring-2 ring-white/60"
            >
              <span className="text-amber-600">👑</span>
              <span>ກັບຄືນບັນຊີແອັດມິນ</span>
            </button>
          </div>
        )}
        {activeTab !== 'home' && (
        <header className={`glass shrink-0 !border-x-0 !border-t-0 border-b border-slate-200/60 dark:border-white/12 px-3 sm:px-6 lg:px-8 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:py-3 ${activeTab === 'settings' ? 'hidden' : 'flex'} flex-col lg:flex-row items-center justify-between z-20 sticky top-0 transition-colors duration-300 mx-0 sm:mx-4 mt-0 sm:mt-4 lg:rounded-t-[30px] gap-2 sm:gap-3`}>
          
          {/* Top Row on Mobile/Tablet: Hamburger, Title, Right Action Cluster */}
          <div className="flex items-center justify-between w-full lg:w-auto shrink-0 gap-1.5 sm:gap-2">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <button
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setSidebarOpen(true);
                  } else {
                    setSidebarExpanded(!sidebarExpanded);
                  }
                }}
                aria-label="ເປີດປິດເມນູ"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/80 dark:bg-[#17233b]/95 backdrop-blur-md border border-slate-200/80 dark:border-white/15 flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1f2f4e] transition-all duration-200 shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)] active:scale-95 shrink-0 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className={`w-[18px] h-[18px] sm:w-5 sm:h-5 transition-transform duration-300 ${!sidebarExpanded ? 'rotate-180' : ''}`}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                </svg>
              </button>
              <div className="min-w-0">
                <h2 className="text-[14.5px] sm:text-xl lg:text-2xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight flex items-center gap-2 whitespace-nowrap truncate">
                  {navConfig.find((n) => n.id === activeTab)?.label}
                </h2>
                <p className="text-[12px] lg:text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium hidden sm:block">
                  ພາບລວມ ແລະ ການຈັດການຂໍ້ມູນລ່າສຸດ — PreOrder
                </p>
              </div>
            </div>

            {/* Mobile/Tablet Right Action Cluster — uniform h-9 / sm:h-10 */}
            <div className="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0">
              <AnimatePresence>
                {showScrollTop && isScrollableMainTab && (
                  <motion.button
                    key="mobile-scroll-top-pill"
                    type="button"
                    initial={{ opacity: 0, scale: 0.85, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.85, y: -4 }}
                    transition={{ duration: 0.18 }}
                    onClick={handleScrollToTop}
                    aria-label="ກັບໄປອໍເດີທຳອິດ"
                    title="ກັບໄປເທິງສຸດ (ອໍເດີທຳອິດ)"
                    className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white shadow-md shadow-teal-500/25 ring-2 ring-white/80 dark:ring-[#17233b] flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.8} stroke="currentColor" className="w-3.5 h-3.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
                      </svg>
                    </span>
                    <span className="text-[11px] sm:text-xs font-extrabold tracking-tight whitespace-nowrap">
                      {activeTab === 'list' ? 'ອໍເດີ #1' : 'ຂຶ້ນເທິງ'}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>
              {activeTab === 'list' ? (
                <button
                  type="button"
                  onClick={toggleOrderAlerts}
                  aria-label={showOrderAlerts ? 'ປິດແຖບແຈ້ງເຕືອນ' : 'ເປີດແຖບແຈ້ງເຕືອນ'}
                  title={showOrderAlerts ? 'ປິດແຖບແຈ້ງເຕືອນ' : 'ເປີດແຖບແຈ້ງເຕືອນ'}
                  className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center transition-all duration-200 shadow-xs active:scale-95 shrink-0 cursor-pointer ${
                    showOrderAlerts
                      ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-200/90 dark:border-rose-400/45'
                      : 'bg-white/80 dark:bg-[#17233b]/95 border-slate-200/80 dark:border-white/15 text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-[#1f2f4e] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)]'
                  }`}
                >
                  {showOrderAlerts ? (
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-[18px] h-[18px] sm:w-5 sm:h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-[18px] h-[18px] sm:w-5 sm:h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.143 17.082a24.248 24.248 0 003.844.148m-3.844-.148a23.856 23.856 0 01-5.455-1.31 8.964 8.964 0 002.3-5.542m3.155 6.852a3 3 0 005.667 1.97m1.965-2.277L21 21m-4.225-4.225a23.81 23.81 0 003.536-1.003A8.967 8.967 0 0118 9.75V9A6 6 0 006.53 6.53m10.245 10.245L6.53 6.53M3 3l3.53 3.53" />
                    </svg>
                  )}
                  {!showOrderAlerts && hasAnyOrderAlerts && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#17233b]" />
                  )}
                </button>
              ) : (
                <ThemeToggle />
              )}
              <button
                onClick={() => handleTabChange('settings')}
                aria-label="ຕັ້ງຄ່າ"
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl backdrop-blur-md border flex items-center justify-center transition-all duration-200 shadow-xs active:scale-95 shrink-0 cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-teal-50 dark:bg-teal-500/20 text-teal-600 dark:text-teal-300 border-teal-300 dark:border-teal-400/45'
                    : 'bg-white/80 dark:bg-[#17233b]/95 border-slate-200/80 dark:border-white/15 text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1f2f4e] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)]'
                }`}
              >
                <Icon name="settings" className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          {/* Central Notification Status Bar (Shown only on Order List page when toggled on) */}
          <AnimatePresence initial={false}>
          {activeTab === 'list' && showOrderAlerts && hasAnyOrderAlerts && (
            <motion.div
              key="order-list-alerts-bar"
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-1.5 sm:gap-2 w-full lg:w-auto lg:flex-1 lg:justify-center min-w-0"
            >
              <AnimatePresence>
                {globalReadyToShipCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'ກຽມສົ່ງເຄື່ອງ');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-gradient-to-r from-red-600 to-rose-600 border border-red-500/80 rounded-xl hover:from-red-700 hover:to-rose-700 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-sm shadow-red-500/25"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-200 opacity-90"></span>
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-white"></span>
                      </span>
                      <span className="text-[11px] sm:text-xs font-extrabold text-white whitespace-nowrap truncate">
                        ກຽມສົ່ງເຄື່ອງ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-white text-red-600 text-[10px] sm:text-[11px] font-black tabular-nums shrink-0 shadow-2xs">
                      {globalReadyToShipCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {globalArrivedCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'ເຄື່ອງມາຮອດແລ້ວ');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-red-50/90 dark:bg-red-500/10 border border-red-200/80 dark:border-red-500/25 rounded-xl hover:bg-red-100/80 dark:hover:bg-red-500/20 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-red-500"></span>
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-red-700 dark:text-red-300 whitespace-nowrap truncate">
                        ເຄື່ອງມາຮອດແລ້ວ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-red-500 text-white text-[10px] sm:text-[11px] font-extrabold tabular-nums shrink-0 shadow-2xs">
                      {globalArrivedCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {globalPendingNotifyCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'pending_notify');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-sky-50/90 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/25 rounded-xl hover:bg-sky-100/80 dark:hover:bg-sky-500/20 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-sky-500"></span>
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap truncate">
                        ລໍຖ້າແຈ້ງ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-sky-500 text-white text-[10px] sm:text-[11px] font-extrabold tabular-nums shrink-0 shadow-2xs">
                      {globalPendingNotifyCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {globalPendingOrderCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'ຮັບອໍເດີແລ້ວ');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-orange-50/90 dark:bg-orange-500/10 border border-orange-200/80 dark:border-orange-500/25 rounded-xl hover:bg-orange-100/80 dark:hover:bg-orange-500/20 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-orange-500"></span>
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-orange-700 dark:text-orange-300 whitespace-nowrap truncate">
                        ລໍຖ້າສັ່ງ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-orange-500 text-white text-[10px] sm:text-[11px] font-extrabold tabular-nums shrink-0 shadow-2xs">
                      {globalPendingOrderCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {globalStarredCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'starred');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 rounded-xl hover:bg-amber-100/80 dark:hover:bg-amber-500/20 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500 shrink-0">
                        <path fillRule="evenodd" d="M10.868 2.884c-.321-.772-1.415-.772-1.736 0l-1.83 4.401-4.753.381c-.833.067-1.171 1.107-.536 1.651l3.62 3.102-1.106 4.637c-.194.813.691 1.456 1.405 1.02L10 15.591l4.069 2.485c.713.436 1.598-.207 1.404-1.02l-1.106-4.637 3.62-3.102c.635-.544.297-1.584-.536-1.65l-4.752-.382-1.831-4.401z" clipRule="evenodd" />
                      </svg>
                      <span className="text-[11px] sm:text-xs font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap truncate">
                        ຕິດດາວ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-amber-500 text-white text-[10px] sm:text-[11px] font-extrabold tabular-nums shrink-0 shadow-2xs">
                      {globalStarredCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {globalSentCount > 0 && (
                  <motion.button
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={() => {
                      handleTabChange('list', undefined, 'ສົ່ງເຄື່ອງແລ້ວ');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full sm:w-auto sm:flex-auto lg:flex-initial min-w-0 h-8 sm:h-9 px-2 sm:px-3 bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 rounded-xl hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20 transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-between lg:justify-center gap-1 sm:gap-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                      <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-emerald-500"></span>
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap truncate">
                        ສົ່ງເຄື່ອງແລ້ວ
                      </span>
                    </div>
                    <span className="flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-lg bg-emerald-500 text-white text-[10px] sm:text-[11px] font-extrabold tabular-nums shrink-0 shadow-2xs">
                      {globalSentCount}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>
            </motion.div>
          )}
          </AnimatePresence>

          {/* Desktop Right Buttons */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <AnimatePresence>
              {showScrollTop && isScrollableMainTab && (
                <motion.button
                  key="desktop-scroll-top-pill"
                  type="button"
                  initial={{ opacity: 0, scale: 0.88, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.88, y: -4 }}
                  transition={{ duration: 0.18 }}
                  onClick={handleScrollToTop}
                  aria-label="ກັບໄປອໍເດີທຳອິດ"
                  title="ກັບໄປເທິງສຸດ (ອໍເດີທຳອິດ)"
                  className="h-10 px-3.5 rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white shadow-md shadow-teal-500/25 ring-2 ring-white/80 dark:ring-[#17233b] flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.8} stroke="currentColor" className="w-3.5 h-3.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
                    </svg>
                  </span>
                  <span className="text-xs font-extrabold tracking-tight whitespace-nowrap">
                    {activeTab === 'list' ? 'ອໍເດີ #1' : 'ຂຶ້ນເທິງ'}
                  </span>
                </motion.button>
              )}
            </AnimatePresence>
            {activeTab === 'list' ? (
              <button
                type="button"
                onClick={toggleOrderAlerts}
                aria-label={showOrderAlerts ? 'ປິດແຖບແຈ້ງເຕືອນ' : 'ເປີດແຖບແຈ້ງເຕືອນ'}
                title={showOrderAlerts ? 'ປິດແຖບແຈ້ງເຕືອນ' : 'ເປີດແຖບແຈ້ງເຕືອນ'}
                className={`relative w-10 h-10 rounded-xl backdrop-blur-md border flex items-center justify-center transition-all duration-200 shadow-xs active:scale-95 cursor-pointer ${
                  showOrderAlerts
                    ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-200/90 dark:border-rose-400/45'
                    : 'bg-white/80 dark:bg-[#17233b]/95 border-slate-200/80 dark:border-white/15 text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-white dark:hover:bg-[#1f2f4e] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)]'
                }`}
              >
                {showOrderAlerts ? (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.143 17.082a24.248 24.248 0 003.844.148m-3.844-.148a23.856 23.856 0 01-5.455-1.31 8.964 8.964 0 002.3-5.542m3.155 6.852a3 3 0 005.667 1.97m1.965-2.277L21 21m-4.225-4.225a23.81 23.81 0 003.536-1.003A8.967 8.967 0 0118 9.75V9A6 6 0 006.53 6.53m10.245 10.245L6.53 6.53M3 3l3.53 3.53" />
                  </svg>
                )}
                {!showOrderAlerts && hasAnyOrderAlerts && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#17233b]" />
                )}
              </button>
            ) : (
              <ThemeToggle />
            )}
            <button
              onClick={() => handleTabChange('settings')}
              className={`w-10 h-10 rounded-xl backdrop-blur-md border flex items-center justify-center transition-all duration-200 shadow-xs active:scale-95 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-teal-50 dark:bg-teal-500/20 text-teal-600 dark:text-teal-300 border-teal-300 dark:border-teal-400/45'
                  : 'bg-white/80 dark:bg-[#17233b]/95 border-slate-200/80 dark:border-white/15 text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1f2f4e] hover:text-slate-900 dark:hover:text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)]'
              }`}
              title="ຕັ້ງຄ່າ"
            >
              <Icon name="settings" className="w-5 h-5" />
            </button>

            <button
              onClick={() => handleTabChange('add')}
              className="btn-premium h-10 px-4 lg:px-5 rounded-xl text-[13px] font-bold flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span className="hidden sm:inline">ສ້າງອໍເດີໃໝ່</span>
            </button>
          </div>
        </header>
        )}

        {/* Content — full-screen on home tab, glass container on other tabs */}
        <div className={homeStyles.home} style={{ display: activeTab === 'home' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0, width: '100%' }}>
          <div
            className="flex-1 w-full overflow-y-auto overflow-x-hidden overscroll-x-none scrollbar-thin scrollbar-thumb-teal-500/20 hover:scrollbar-thumb-teal-500/40 scrollbar-track-transparent"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 120px)' }}
          >
            <OrderHome
              currentUser={currentUser}
              onNavigate={(tab, search, filter) => handleTabChange(tab as TabType, search, filter)}
              orderCount={orderCount}
              pendingNotify={globalPendingNotifyCount}
              pendingOrder={globalPendingOrderCount}
              sentCount={globalSentCount}
              readyToShipCount={globalReadyToShipCount}
              canAccessChat={canAccessChat}
              unreadChatCount={CHAT_COMING_SOON ? 0 : globalUnreadChatCount}
              fbChatError={CHAT_COMING_SOON ? false : fbChatError}
              chatComingSoon={CHAT_COMING_SOON}
              permissions={staffPerms}
              isStaff={isStaff}
              staffName={currentUser?.staffName}
            />
          </div>
        </div>

        <div 
          ref={scrollContainerRef}
          onScroll={handleMainScroll}
          className={`flex-1 w-full max-w-full ${
            activeTab === 'chat'
              ? 'overflow-hidden flex flex-col min-h-0 px-0 sm:px-4 lg:px-8 py-0 sm:py-1 mx-0 sm:mx-4 mb-0 sm:mb-4 lg:rounded-b-[30px] glass !border-t-0 !border-x-0 sm:!border-x !shadow-none'
              : activeTab === 'settings'
              ? 'overflow-y-auto overflow-x-hidden overscroll-x-none px-0 py-0 mx-0 mb-0'
              : activeTab === 'list'
              ? 'overflow-y-auto overflow-x-hidden overscroll-y-contain overscroll-x-none px-0 pt-0 pb-1 sm:pb-6 lg:pb-8 mx-0 sm:mx-4 mb-0 sm:mb-4 lg:rounded-b-[30px] glass !border-t-0 !border-x-0 sm:!border-x !shadow-none'
              : 'overflow-y-auto overflow-x-hidden overscroll-x-none px-0 sm:px-6 lg:px-8 py-1 sm:py-6 lg:py-8 mx-0 sm:mx-4 mb-0 sm:mb-4 lg:rounded-b-[30px] glass !border-t-0 !border-x-0 sm:!border-x !shadow-none'
          } scrollbar-thin scrollbar-thumb-teal-500/20 hover:scrollbar-thumb-teal-500/40 scrollbar-track-transparent ${activeTab === 'home' ? 'hidden' : 'block'}`}
          style={{ paddingBottom: activeTab === 'chat' ? (isInsideMobileChat ? 'max(env(safe-area-inset-bottom), 8px)' : 'calc(env(safe-area-inset-bottom) + 68px)') : (isKeyboardOpen ? 'calc(env(safe-area-inset-bottom) + 24px)' : 'calc(env(safe-area-inset-bottom) + 120px)') }}
        >
          <div className={`w-full max-w-[1720px] mx-auto ${activeTab === 'chat' ? 'h-full flex-1 flex flex-col min-h-0' : 'min-h-full'}`}>
            <div
              className={activeTab === 'chat' ? 'h-full flex-1 flex flex-col min-h-0' : 'min-h-full'}
            >
              <div className={activeTab === 'chat' ? 'h-full flex-1 flex flex-col min-h-0' : 'min-h-full'}>
                {(activeTab === 'dashboard' || visitedTabs.has('dashboard')) && staffPerms.canViewDashboard && (
                  <div style={{ display: activeTab === 'dashboard' ? 'block' : 'none' }} className="space-y-2">
                    <OrderHome
                      financeOnly
                      isActive={activeTab === 'dashboard'}
                      onNavigate={(tab, search, filter) => handleTabChange(tab as TabType, search, filter)}
                      permissions={staffPerms}
                      isStaff={isStaff}
                      staffName={currentUser?.staffName}
                    />
                    <OrderDashboard
                      isActive={activeTab === 'dashboard'}
                      hideTopControls
                      onViewAll={(statusFilter) =>
                        handleTabChange('list', undefined, statusFilter)
                      }
                    />
                  </div>
                )}
                {(activeTab === 'add' || visitedTabs.has('add') || Boolean(editOrderId)) && (
                  <div style={{ display: activeTab === 'add' ? 'block' : 'none' }}>
                    <OrderForm
                      isActive={activeTab === 'add'}
                      currentUser={currentUser}
                      editId={editOrderId || undefined}
                      preSelectedAgentId={preSelectedAgentId || undefined}
                      resetTrigger={addResetTrigger}
                      onCancel={() => {
                        setEditOrderId(null);
                        setPreSelectedAgentId(null);
                        handleTabChange('list');
                      }}
                      onSuccess={(savedOrder) => {
                        setEditOrderId(null);
                        setPreSelectedAgentId(null);
                        if (savedOrder) {
                          setInitialBillOrder(savedOrder);
                        }
                        handleTabChange('list');
                      }}
                    />
                  </div>
                )}
                {(activeTab === 'list' || visitedTabs.has('list')) && (
                  <div style={{ display: activeTab === 'list' ? 'block' : 'none' }}>
                    <OrderList
                      currentUser={currentUser}
                      onEdit={handleEditOrder}
                      onAdd={() => handleTabChange('add')}
                      initialFilter={globalPendingFilter}
                      initialSearch={globalSearch}
                      isActive={activeTab === 'list'}
                      showOverview={showOrderAlerts}
                      initialBillOrder={initialBillOrder}
                      onClearInitialBillOrder={() => setInitialBillOrder(null)}
                    />
                  </div>
                )}
                {(activeTab === 'bills' || visitedTabs.has('bills')) && (
                  <div style={{ display: activeTab === 'bills' ? 'block' : 'none' }}>
                    <OrderBills
                      isActive={activeTab === 'bills'}
                      onOpenInList={(search) => handleTabChange('list', search)}
                    />
                  </div>
                )}
                {(activeTab === 'cod' || visitedTabs.has('cod')) && (
                  <div style={{ display: activeTab === 'cod' ? 'block' : 'none' }}>
                    <OrderCod
                      isActive={activeTab === 'cod'}
                      onOpenInList={(search) => handleTabChange('list', search)}
                    />
                  </div>
                )}
                {(activeTab === 'issues' || visitedTabs.has('issues')) && (
                  <div style={{ display: activeTab === 'issues' ? 'block' : 'none' }}>
                    <OrderIssues isActive={activeTab === 'issues'} />
                  </div>
                )}
                {(activeTab === 'stock' || visitedTabs.has('stock')) && staffPerms.canManageStock && (
                  <div style={{ display: activeTab === 'stock' ? 'block' : 'none' }}>
                    <OrderStock
                      isActive={activeTab === 'stock'}
                      currentUser={currentUser}
                      onOpenCreatedOrder={(savedOrder) => {
                        if (savedOrder) setInitialBillOrder(savedOrder);
                        handleTabChange('list');
                      }}
                    />
                  </div>
                )}
                {(activeTab === 'agent' || visitedTabs.has('agent')) && staffPerms.canManageAgents && (
                  <div style={{ display: activeTab === 'agent' ? 'block' : 'none' }}>
                    <OrderAgent isActive={activeTab === 'agent'} onCreateOrder={(agId) => { setPreSelectedAgentId(agId); handleTabChange('add'); }} onEdit={handleEditOrder} />
                  </div>
                )}
                {(activeTab === 'staff' || visitedTabs.has('staff')) && !isStaff && (
                  <div style={{ display: activeTab === 'staff' ? 'block' : 'none' }}>
                    <OrderStaff currentUser={currentUser} onEditOrder={handleEditOrder} />
                  </div>
                )}
                {(activeTab === 'wallet' || visitedTabs.has('wallet')) && staffPerms.canViewWallet && (
                  <div style={{ display: activeTab === 'wallet' ? 'block' : 'none' }}>
                    <OrderWallet isActive={activeTab === 'wallet'} onEditOrder={handleEditOrder} />
                  </div>
                )}
                <div style={{ display: activeTab === 'chat' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%' }}>
                  {!CHAT_COMING_SOON && canAccessChat ? (
                    <ChatInbox
                      isActive={activeTab === 'chat'}
                      currentUser={currentUser}
                      onNavigateTab={(tab) => handleTabChange(tab as TabType)}
                      onMobileViewChange={(view) => setIsInsideMobileChat(view === 'chat')}
                      onUnreadCountChange={setGlobalUnreadChatCount}
                      onFbStatusChange={setFbChatError}
                      externalConvoId={pendingExternalConvoId}
                      onClearExternalConvoId={() => setPendingExternalConvoId(null)}
                    />
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 m-4 shadow-sm">
                      <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center text-3xl mb-4">
                        🔒
                      </div>
                      <h3 className="text-lg font-black text-slate-800 dark:text-white mb-2">
                        ບໍ່ໄດ້ຮັບອະນຸຍາດເຂົ້າເຖິງຫ້ອງແຊັດ
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mb-6 leading-relaxed">
                        ຫ້ອງແຊັດລວມຖືກລັອກໄວ້ສະເພາະເຈົ້າຂອງຮ້ານຫຼັກເທົ່ານັ້ນ. ບັນຊີອື່ນບໍ່ສາມາດເບິ່ງ ຫຼື ເຂົ້າເຖິງຂໍ້ຄວາມລູກຄ້າໄດ້ ເວັ້ນເສຍແຕ່ໄດ້ຮັບອະນຸຍາດຈາກຮ້ານຫຼັກ.
                      </p>
                      <button
                        onClick={() => handleTabChange('home')}
                        className="px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                      >
                        ກັບໄປໜ້າຫຼັກ
                      </button>
                    </div>
                  )}
                </div>
                {(activeTab === 'notes' || visitedTabs.has('notes')) && (
                  <div style={{ display: activeTab === 'notes' ? 'block' : 'none' }}>
                    <OrderNotes isActive={activeTab === 'notes'} />
                  </div>
                )}
                {(activeTab === 'settings' || visitedTabs.has('settings')) && (
                  <div style={{ display: activeTab === 'settings' ? 'block' : 'none' }}>
                    <OrderSettings
                      currentUser={currentUser}
                      isActive={activeTab === 'settings'}
                      onBackHome={() => handleTabChange('home')}
                      onEditOrder={handleEditOrder}
                      onAccountUpdated={(patch) =>
                        setCurrentUser((prev) => (prev ? { ...prev, ...patch } : prev))
                      }
                    />
                  </div>
                )}
                {staffPerms.canManageExpenses && (activeTab === 'expenses' || visitedTabs.has('expenses')) && (
                  <div style={{ display: activeTab === 'expenses' ? 'block' : 'none' }}>
                    <OtherExpenses isActive={activeTab === 'expenses'} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ─── MODERN MINIMAL MOBILE BOTTOM NAVIGATION ─── */}
      <nav className={`lg:hidden fixed bottom-0 inset-x-0 w-full max-w-full overflow-x-hidden z-30 bg-white/95 dark:bg-[#0f182c]/94 backdrop-blur-2xl border-t border-slate-200/80 dark:border-white/15 shadow-[0_-4px_20px_rgba(15,23,42,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_-12px_32px_rgba(0,0,0,0.65)] pb-[env(safe-area-inset-bottom)] transition-all duration-300 ${
        (activeTab === 'chat' && isInsideMobileChat) || isKeyboardOpen
          ? 'translate-y-full opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}>
        <div className="relative max-w-lg mx-auto h-[64px] px-2 grid grid-cols-5 items-center">
          {/* Left 2 Items */}
          {bottomNavItems.slice(0, 2).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleTabChange(item.id)}
                className={`relative flex flex-col items-center justify-center h-[50px] mx-0.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer group ${
                  isActive
                    ? 'bg-teal-50/90 dark:bg-teal-400/18 dark:ring-1 dark:ring-teal-400/35 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                }`}
              >
                <div
                  className={`relative z-10 transition-colors duration-200 ${
                    isActive
                      ? 'text-teal-600 dark:text-teal-300'
                      : 'text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white'
                  }`}
                >
                  <Icon name={item.icon} className="w-5 h-5" />
                </div>
                <span
                  className={`relative z-10 text-[10.5px] leading-none mt-1.5 tracking-tight transition-colors duration-200 ${
                    isActive
                      ? 'font-bold text-teal-700 dark:text-teal-200'
                      : 'font-medium text-slate-500 dark:text-slate-300/85'
                  }`}
                >
                  {item.label}
                </span>
                {item.id === 'list' && orderCount > 0 && (
                  <span className="absolute top-1 right-2.5 min-w-[17px] h-[17px] px-1 bg-rose-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-[#0f182c] z-20">
                    {orderCount > 99 ? '99+' : orderCount}
                  </span>
                )}
              </button>
            );
          })}

          {/* Center Clean Action Button (Full, Modern, Label-Free Create Order) */}
          <div className="flex items-center justify-center h-full px-1">
            <button
              type="button"
              onClick={() => handleTabChange('add')}
              aria-label="ເພີ່ມອໍເດີໃໝ່"
              title="ເພີ່ມອໍເດີໃໝ່"
              className={`w-full max-w-[60px] h-[48px] rounded-[18px] flex items-center justify-center focus:outline-none cursor-pointer active:scale-92 transition-all duration-200 ${
                activeTab === 'add'
                  ? 'bg-gradient-to-br from-slate-800 to-slate-950 dark:from-teal-400 dark:to-emerald-500 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_18px_-3px_rgba(15,23,42,0.45)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_20px_-2px_rgba(20,184,166,0.55)] ring-2 ring-teal-500/35'
                  : 'bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 hover:brightness-105 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_6px_16px_-3px_rgba(13,148,136,0.45)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_6px_18px_-2px_rgba(20,184,166,0.5)]'
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2.75}
                stroke="currentColor"
                className="w-7 h-7"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
            </button>
          </div>

          {/* Right 2 Items */}
          {bottomNavItems.slice(2).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleTabChange(item.id)}
                className={`relative flex flex-col items-center justify-center h-[50px] mx-0.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer group ${
                  isActive
                    ? 'bg-teal-50/90 dark:bg-teal-400/18 dark:ring-1 dark:ring-teal-400/35 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                }`}
              >
                <div
                  className={`relative z-10 transition-colors duration-200 ${
                    isActive
                      ? 'text-teal-600 dark:text-teal-300'
                      : 'text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white'
                  }`}
                >
                  <Icon name={item.icon} className="w-5 h-5" />
                </div>
                <span
                  className={`relative z-10 text-[10.5px] leading-none mt-1.5 tracking-tight transition-colors duration-200 ${
                    isActive
                      ? 'font-bold text-teal-700 dark:text-teal-200'
                      : 'font-medium text-slate-500 dark:text-slate-300/85'
                  }`}
                >
                  {item.label}
                </span>
                {item.id === 'bills' && globalReadyToShipCount > 0 && (
                  <span className="absolute top-1 right-2.5 min-w-[17px] h-[17px] px-1 bg-rose-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-[#0f182c] z-20">
                    {globalReadyToShipCount > 99 ? '99+' : globalReadyToShipCount}
                  </span>
                )}
                {item.id === 'chat' && !CHAT_COMING_SOON && globalUnreadChatCount > 0 && (
                  <span className="absolute top-1 right-2.5 min-w-[17px] h-[17px] px-1 bg-rose-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-[#0f182c] z-20">
                    {globalUnreadChatCount > 99 ? '99+' : globalUnreadChatCount}
                  </span>
                )}
                {item.id === 'chat' && !CHAT_COMING_SOON && globalUnreadChatCount === 0 && fbChatError && (
                  <span className="absolute top-1 right-2.5 min-w-[17px] h-[17px] px-1 bg-amber-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-[#0f182c] z-20 animate-pulse" title="Facebook Token ໝົດອາຍຸ">
                    !
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ─── PREMIUM COMING SOON MODAL FOR CHAT ROOM ─── */}
      <BaseModal
        isOpen={showChatComingSoon}
        onClose={() => setShowChatComingSoon(false)}
        maxWidth="max-w-sm"
        width="w-[92vw] sm:w-full"
        bodyClassName="p-0 overflow-hidden bg-white dark:bg-slate-900"
      >
        <div className="relative overflow-hidden">
          {/* Decorative Gradient Header */}
          <div className="relative bg-gradient-to-br from-teal-500 via-cyan-600 to-indigo-600 px-6 pt-8 pb-7 text-center text-white">
            <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/10 blur-xl pointer-events-none" />
            <div className="absolute -bottom-10 -left-10 w-32 h-32 rounded-full bg-teal-300/20 blur-xl pointer-events-none" />

            <div className="relative mx-auto w-16 h-16 rounded-[22px] bg-white/20 backdrop-blur-md ring-1 ring-white/35 shadow-lg flex items-center justify-center mb-3.5">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-8 h-8 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a.75.75 0 01-.874-.823c.094-.657.34-1.464.71-2.227C3.067 16.29 2.25 14.254 2.25 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
              </svg>
              <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-amber-950 text-xs flex items-center justify-center shadow-md font-black">
                ✨
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-[10.5px] font-black tracking-wider uppercase ring-1 ring-white/25">
              <span>🚀</span>
              <span>ກຳລັງອັບເກຣດລະບົບ • COMING SOON</span>
            </span>

            <h3 className="text-lg sm:text-xl font-black tracking-tight mt-3 leading-snug">
              ຫ້ອງແຊັດລວມເວີຊັນໃໝ່
              <br />
              ພ້ອມເປີດໃຫ້ບໍລິການໄວໆນີ້
            </h3>
          </div>

          {/* Body Content */}
          <div className="p-5 sm:p-6 space-y-4">
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 text-center leading-relaxed">
              ພວກເຮົາກຳລັງພັດທະນາ ແລະ ຍົກລະດັບລະບົບຫ້ອງແຊັດໃຫ້ໄວ, ສະຖຽນ ແລະ ຕອບລູກຄ້າໄດ້ສະດວກຍິ່ງຂຶ້ນ ຂໍອະໄພໃນຄວາມບໍ່ສະດວກຊົ່ວຄາວເດີ້ 💗
            </p>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-200 font-semibold">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-teal-100 dark:bg-teal-500/20 text-teal-600 dark:text-teal-300 flex items-center justify-center text-xs shrink-0">⚡</span>
                <span>ຕອບແຊັດໄວແບບ Realtime ລື່ນໄຫຼກວ່າເດີມ</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-xs shrink-0">💬</span>
                <span>ເຊື່ອມຕໍ່ Facebook &amp; ແຈ້ງເຕືອນສະຖຽນຂຶ້ນ</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-violet-600 dark:text-violet-300 flex items-center justify-center text-xs shrink-0">📦</span>
                <span>ເປີດບິນ &amp; ຕອບລູກຄ້າໄດ້ໃນໜ້າດຽວ</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowChatComingSoon(false)}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-teal-500 via-cyan-600 to-indigo-600 hover:brightness-105 text-white text-sm font-black shadow-md shadow-teal-500/25 active:scale-98 transition-all cursor-pointer"
            >
              ຮັບຊາບ · ປິດໜ້າຕ່າງ
            </button>
          </div>
        </div>
      </BaseModal>

      {/* ─── LEGACY ACCOUNT SECURITY UPGRADE MODAL (Updates existing shop in-place) ─── */}
      {currentUser && !currentUser.isStaff && (
        <AccountSecurityUpgradeModal
          isOpen={showSecurityUpgradeModal}
          account={currentUser}
          onClose={() => {
            setShowSecurityUpgradeModal(false);
            if (typeof window !== 'undefined' && currentUser?.shopSlug) {
              sessionStorage.setItem(`security_upgrade_snoozed_${currentUser.shopSlug}`, '1');
            }
          }}
          onUpgraded={(updatedAcc) => {
            applySessionToStorage(updatedAcc);
            setCurrentUser(updatedAcc);
            if (typeof window !== 'undefined') {
              sessionStorage.removeItem(`security_upgrade_snoozed_${updatedAcc.shopSlug}`);
              window.dispatchEvent(new CustomEvent('shop_profile_updated'));
            }
          }}
        />
      )}
    </div>
  );
}
