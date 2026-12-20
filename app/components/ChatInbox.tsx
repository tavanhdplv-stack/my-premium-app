'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/app/lib/supabase';
import { filterNotesForCurrentShop } from '@/app/lib/shopFilter';
import { uploadImageDirect } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import Swal from 'sweetalert2';
import type { UserAccount } from './PhoneAuth';

export interface Conversation {
  id: string;
  platform: 'facebook' | 'whatsapp' | 'tiktok';
  customer_id: string;
  customer_name: string;
  customer_avatar?: string;
  last_message?: string;
  unread_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_type: 'customer' | 'agent';
  text: string;
  mid?: string;
  created_at: string;
}

interface NoteTemplate {
  id: string;
  title: string;
  content: string;
}

interface FbChatConfig {
  pageAccessToken: string;
  pageId: string;
  pageName?: string;
  updatedAt?: string;
}

const DEFAULT_FB_PAGE_ID = '1094386023748934';
const FB_CONFIG_NOTE_TITLE = '___FB_CHAT_CONFIG___';
const FB_CONFIG_STORAGE_KEY = 'fb_chat_config_v1';

interface ChatInboxProps {
  isActive?: boolean;
  onNavigateTab?: (tab: string) => void;
  onMobileViewChange?: (view: 'list' | 'chat') => void;
  currentUser?: UserAccount | null;
  onUnreadCountChange?: (count: number) => void;
  onFbStatusChange?: (hasError: boolean) => void;
  externalConvoId?: string | null;
  onClearExternalConvoId?: () => void;
}

const DEFAULT_TEMPLATES: NoteTemplate[] = [
  { id: 'def_1', title: 'ທັກທາຍ', content: 'ສະບາຍດີເຈົ້າ! ຮ້ານເຮົາ ຍິນດີໃຫ້ບໍລິການ ສົນໃຈສິນຄ້າໂຕໃດສອບຖາມໄດ້ເລີຍເດີເຈົ້າ' },
  { id: 'def_2', title: 'ບັນຊີໂອນ', content: 'ເລກບັນຊີ BCEL:\n160-12-00-12345678-001\nຊື່: ຮ້ານຄ້າ\nໂອນແລ້ວສົ່ງສະລິບແຈ້ງໄດ້ເລີຍເດີເຈົ້າ' },
  { id: 'def_3', title: 'ຂໍທີ່ຢູ່', content: 'ຂໍຊື່, ເບີໂທລະສັບຕິດຕໍ່ ແລະ ສາຂາຂົນສົ່ງ/ບ້ານ ຈັດສົ່ງແດ່ເດີເຈົ້າ' },
  { id: 'def_4', title: 'ຮັບຍອດ', content: 'ໄດ້ຮັບຍອດໂອນຮຽບຮ້ອຍແລ້ວເດີເຈົ້າ! ທາງຮ້ານກຳລັງຈັດກຽມແພັກເຄື່ອງຈັດສົ່ງໃຫ້ໂດຍໄວ' },
  { id: 'def_5', title: 'ຂອບໃຈ', content: 'ຂອບໃຈລູກຄ້າຫຼາຍໆທີ່ອຸດໜູນຮ້ານເຮົາເດີເຈົ້າ ໂອກາດໜ້າຍິນດີໃຫ້ບໍລິການອີກເດີ!' },
];

export default function ChatInbox({
  isActive = true,
  onNavigateTab,
  onMobileViewChange,
  currentUser,
  onUnreadCountChange,
  onFbStatusChange,
  externalConvoId,
  onClearExternalConvoId,
}: ChatInboxProps) {
  const shopName =
    currentUser?.shopName ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') ||
    'ຮ້ານຄ້າ';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConvo, setSelectedConvo] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [filterPlatform, setFilterPlatform] = useState<'all' | 'facebook' | 'whatsapp' | 'tiktok'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [syncingFb, setSyncingFb] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [readMids, setReadMids] = useState<Set<string>>(new Set());

  // Facebook Connection & Dynamic Token States
  const [fbConfig, setFbConfig] = useState<FbChatConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(FB_CONFIG_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.pageAccessToken) {
            return {
              pageAccessToken: parsed.pageAccessToken,
              pageId: parsed.pageId || DEFAULT_FB_PAGE_ID,
              pageName: parsed.pageName || '',
              updatedAt: parsed.updatedAt,
            };
          }
        }
      } catch {}
    }
    return {
      pageAccessToken: '',
      pageId: DEFAULT_FB_PAGE_ID,
      pageName: '',
    };
  });
  const fbConfigRef = useRef<FbChatConfig>(fbConfig);
  useEffect(() => {
    fbConfigRef.current = fbConfig;
  }, [fbConfig]);

  const [fbStatus, setFbStatus] = useState<'idle' | 'ok' | 'error' | 'missing'>('idle');
  const [fbErrorDetail, setFbErrorDetail] = useState<string | null>(null);
  const [showFbConfigModal, setShowFbConfigModal] = useState(false);
  const [fbTokenInput, setFbTokenInput] = useState('');
  const [fbPageIdInput, setFbPageIdInput] = useState(DEFAULT_FB_PAGE_ID);
  const [verifyingFbToken, setVerifyingFbToken] = useState(false);
  const [detectedPages, setDetectedPages] = useState<{ id: string; name: string; access_token: string }[]>([]);

  // New Chat Modal States
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatPlatform, setNewChatPlatform] = useState<'whatsapp' | 'tiktok' | 'facebook'>('whatsapp');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newInitialMsg, setNewInitialMsg] = useState('');
  const [creatingChat, setCreatingChat] = useState(false);
  const [isTikTokConnected, setIsTikTokConnected] = useState(false);

  // Quick Replies Drawer
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [quickTemplates, setQuickTemplates] = useState<NoteTemplate[]>(DEFAULT_TEMPLATES);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAtBottomRef = useRef(true);
  const prevConvoIdRef = useRef<string | null>(null);
  const selectedConvoIdRef = useRef<string | null>(null);
  const isSendingRef = useRef(false);
  const isSyncingFbRef = useRef(false);
  const syncedConvoOnceSetRef = useRef<Set<string>>(new Set());
  const conversationsRef = useRef<Conversation[]>([]);
  const onNavigateTabRef = useRef(onNavigateTab);

  useEffect(() => {
    onNavigateTabRef.current = onNavigateTab;
  }, [onNavigateTab]);

  useEffect(() => {
    conversationsRef.current = conversations;
    const totalUnread = conversations.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0);
    onUnreadCountChange?.(totalUnread);

    // Update PWA Home Screen App Badge if supported
    if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator) {
      try {
        if (totalUnread > 0) {
          (navigator as any).setAppBadge(totalUnread).catch(() => {});
        } else {
          (navigator as any).clearAppBadge?.().catch(() => {});
        }
      } catch {}
    }
  }, [conversations, onUnreadCountChange]);

  useEffect(() => {
    onFbStatusChange?.(fbStatus === 'error' || fbStatus === 'missing');
  }, [fbStatus, onFbStatusChange]);

  useEffect(() => {
    selectedConvoIdRef.current = selectedConvo?.id || null;
  }, [selectedConvo?.id]);

  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  const notifiedMidsSet = useRef<Set<string>>(new Set());
  const isInitialMountComplete = useRef(false);
  const lastSoundTimeRef = useRef<number>(0);

  // Trigger Native System Heads-Up Notification (Android Phone Screen & PC)
  const showNativeNotification = useCallback(async (
    title: string,
    body: string,
    convoId?: string
  ) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const cleanBody = (body || 'ສົ່ງຂໍ້ຄວາມຫາທ່ານ').substring(0, 120);
    const baseUrl = (typeof window !== 'undefined' ? window.location.origin : '') + '/?tab=chat' + (convoId ? `&convoId=${convoId}` : '');
    const swNotifOptions: any = {
      body: cleanBody,
      icon: '/icon-192.png',
      badge: '/icon.png',
      tag: convoId ? `chat-${convoId}` : `chat-general-${Date.now()}`,
      renotify: true,
      requireInteraction: false,
      vibrate: [250, 100, 250, 100, 250],
      data: {
        url: baseUrl,
        tab: 'chat',
        convoId,
      },
      actions: [
        { action: 'open_chat', title: '💬 ເປີດຕອບແຊັດ' },
      ],
    };

    // 1. Android & PWA ServiceWorkerRegistration.showNotification() with timeout guard
    if ('serviceWorker' in navigator) {
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, swNotifOptions);
          return;
        }
      } catch (swErr) {
        console.warn('SW showNotification fallback:', swErr);
      }
    }

    // 2. Fallback for Desktop/Mobile browsers without active SW (MUST omit `actions`!)
    try {
      const n = new Notification(title, {
        body: cleanBody,
        icon: '/icon-192.png',
        tag: convoId ? `chat-${convoId}` : `chat-general-${Date.now()}`,
      });
      n.onclick = () => {
        window.focus();
        onNavigateTabRef.current?.('chat');
        if (convoId) {
          const c = conversationsRef.current.find((item) => item.id === convoId);
          if (c) {
            selectedConvoIdRef.current = c.id;
            setSelectedConvo({ ...c, unread_count: 0 });
            setMobileView('chat');
          }
        }
      };
    } catch (e) {
      console.warn('new Notification failed:', e);
    }
  }, []);

  const audioCtxRef = useRef<AudioContext | null>(null);

  // Play pleasant double chime notification sound using a single reused AudioContext
  const playNotificationSound = useCallback(() => {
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

      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(587.33, now); // D5
      osc1.frequency.exponentialRampToValueAtTime(880.0, now + 0.1); // A5

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(880.0, now + 0.1);
      osc2.frequency.exponentialRampToValueAtTime(1174.66, now + 0.28); // D6

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.4, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc1.stop(now + 0.12);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.45);
    } catch (e) {
      console.warn('Audio play failed:', e);
    }
  }, []);

  // Trigger sound, vibration, browser notification, and floating toast
  const triggerNewMessageNotification = useCallback(
    (msg: Partial<Message>, customName?: string, allowOlderUnread = false) => {
      const key = msg.mid || msg.id || `${msg.conversation_id}-${msg.created_at}-${msg.text}`;
      if (!key || notifiedMidsSet.current.has(key)) return;
      notifiedMidsSet.current.add(key);

      // Suppress notifications during initial page mount so historical DB messages never spam
      if (!isInitialMountComplete.current && !allowOlderUnread) return;

      // Reject ancient messages (> 24 hours old) unless explicitly allowed
      const msgTime = msg.created_at ? new Date(msg.created_at).getTime() : Date.now();
      if (!allowOlderUnread && (!msgTime || isNaN(msgTime) || Date.now() - msgTime > 24 * 60 * 60 * 1000)) {
        return;
      }

      // 1. Sound and Vibration (throttled to max once every 2 seconds)
      const now = Date.now();
      if (now - lastSoundTimeRef.current > 2000) {
        lastSoundTimeRef.current = now;
        playNotificationSound();
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([200, 100, 200]);
          } catch {}
        }
      }

      // 2. If user is actively viewing this exact conversation with window focused, skip popup banner
      const isActivelyViewing =
        selectedConvoIdRef.current === msg.conversation_id &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        document.hasFocus();

      if (isActivelyViewing) return;

      // 3. Resolve customer name from ref (never stale!)
      const convo = conversationsRef.current.find((c) => c.id === msg.conversation_id);
      const name = customName || convo?.customer_name || 'ລູກຄ້າ';
      const cleanText = (msg.text || '')
        .replace(/\[ຮູບພາບ\]\s*/g, '📷 [ຮູບພາບ] ')
        .replace(/\[ວິດີໂອ\]\s*/g, '🎥 [ວິດີໂອ] ')
        .replace(/\[ໄຟລ໌\]\s*/g, '📎 [ໄຟລ໌] ')
        .trim()
        .substring(0, 90);

      // 4. Device Heads-Up Popup Notification
      showNativeNotification(`💬 ຂໍ້ຄວາມໃໝ່ຈາກ ${name}`, cleanText || 'ສົ່ງຂໍ້ຄວາມຫາທ່ານ', msg.conversation_id);

      // 5. In-App SweetAlert Toast (works across ALL tabs in the app!)
      const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 6000,
        timerProgressBar: true,
        didOpen: (toast) => {
          toast.addEventListener('mouseenter', Swal.stopTimer);
          toast.addEventListener('mouseleave', Swal.resumeTimer);
          toast.addEventListener('click', () => {
            onNavigateTabRef.current?.('chat');
            const latestConvo = conversationsRef.current.find((c) => c.id === msg.conversation_id) || convo;
            if (latestConvo) {
              selectedConvoIdRef.current = latestConvo.id;
              setSelectedConvo({ ...latestConvo, unread_count: 0 });
              setMobileView('chat');
              supabase.from('conversations').update({ unread_count: 0 }).eq('id', latestConvo.id).then();
            }
            Swal.close();
          });
        },
      });
      Toast.fire({
        icon: 'info',
        title: `🔔 ຂໍ້ຄວາມໃໝ່ຈາກ ${name}`,
        text: cleanText || 'ກົດເພື່ອເປີດຕອບແຊັດ',
      });

      // 6. Alert Browser Tab Title
      if (typeof document !== 'undefined') {
        const origTitle = document.title.replace(/^\(🔔\s*ຂໍ້ຄວາມໃໝ່\)\s*/, '');
        document.title = `(🔔 ຂໍ້ຄວາມໃໝ່) ${origTitle}`;
      }
    },
    [playNotificationSound, showNativeNotification]
  );

  const triggerNotificationRef = useRef(triggerNewMessageNotification);
  useEffect(() => {
    triggerNotificationRef.current = triggerNewMessageNotification;
  }, [triggerNewMessageNotification]);

  // Load saved Facebook Token config from Supabase `notes`
  const loadRemoteFbConfig = useCallback(async (): Promise<FbChatConfig> => {
    try {
      const { data } = await supabase
        .from('notes')
        .select('content')
        .eq('title', FB_CONFIG_NOTE_TITLE)
        .maybeSingle();

      if (data?.content) {
        const parsed = JSON.parse(data.content);
        if (parsed?.pageAccessToken) {
          const nextCfg: FbChatConfig = {
            pageAccessToken: String(parsed.pageAccessToken).trim(),
            pageId: String(parsed.pageId || DEFAULT_FB_PAGE_ID).trim(),
            pageName: parsed.pageName || '',
            updatedAt: parsed.updatedAt,
          };
          fbConfigRef.current = nextCfg;
          setFbConfig(nextCfg);
          if (typeof window !== 'undefined') {
            localStorage.setItem(FB_CONFIG_STORAGE_KEY, JSON.stringify(nextCfg));
          }
          return nextCfg;
        }
      }
    } catch {}
    return fbConfigRef.current;
  }, []);

  const saveFbConfig = async (cfg: FbChatConfig) => {
    fbConfigRef.current = cfg;
    setFbConfig(cfg);
    if (typeof window !== 'undefined') {
      localStorage.setItem(FB_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }

    try {
      const { data: existing } = await supabase
        .from('notes')
        .select('id')
        .eq('title', FB_CONFIG_NOTE_TITLE)
        .limit(1);

      const contentStr = JSON.stringify(cfg);
      if (existing && existing.length > 0) {
        await supabase.from('notes').update({ content: contentStr }).eq('id', existing[0].id);
      } else {
        await supabase.from('notes').insert({
          title: FB_CONFIG_NOTE_TITLE,
          content: contentStr,
        });
      }
    } catch (e) {
      console.warn('Could not persist FB config to Supabase notes:', e);
    }
  };

  const handleVerifyAndSaveFbToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawToken = fbTokenInput.trim();
    const manualPageId = fbPageIdInput.trim() || DEFAULT_FB_PAGE_ID;
    if (!rawToken || verifyingFbToken) return;

    setVerifyingFbToken(true);
    setDetectedPages([]);
    try {
      let finalToken = rawToken;
      let finalPageId = manualPageId;
      let finalPageName = '';

      const accRes = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token&limit=25&access_token=${encodeURIComponent(rawToken)}`,
        {},
        15_000
      );
      const accJson = await accRes.json();

      if (accJson?.data && Array.isArray(accJson.data) && accJson.data.length > 0) {
        const matched =
          accJson.data.find((p: any) => p.id === manualPageId) ||
          (accJson.data.length === 1 ? accJson.data[0] : null);

        if (!matched && accJson.data.length > 1) {
          setDetectedPages(accJson.data);
          setVerifyingFbToken(false);
          return;
        }

        if (matched) {
          finalToken = matched.access_token || rawToken;
          finalPageId = matched.id;
          finalPageName = matched.name || '';
        }
      } else {
        const meRes = await fetchWithTimeout(
          `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(rawToken)}`,
          {},
          15_000
        );
        const meJson = await meRes.json();
        if (meJson?.error) {
          throw new Error(meJson.error.message || 'Token ບໍ່ຖືກຕ້ອງ ຫຼື ໝົດອາຍຸ');
        }
        if (meJson?.id) {
          finalPageId = meJson.id;
          finalPageName = meJson.name || '';
        }
      }

      const testRes = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/${finalPageId}/conversations?fields=id,updated_time&limit=1&access_token=${encodeURIComponent(finalToken)}`,
        {},
        15_000
      );
      const testJson = await testRes.json();
      if (testJson?.error) {
        throw new Error(
          `ກວດສອບສິດດຶງແຊັດບໍ່ຜ່ານ: ${testJson.error.message} (ກະລຸນາເລືອກສິດ pages_messaging ແລະ pages_manage_metadata)`
        );
      }

      const newCfg: FbChatConfig = {
        pageAccessToken: finalToken,
        pageId: finalPageId,
        pageName: finalPageName,
        updatedAt: new Date().toISOString(),
      };
      await saveFbConfig(newCfg);
      setFbStatus('ok');
      setFbErrorDetail(null);
      setShowFbConfigModal(false);
      setFbTokenInput('');

      await Swal.fire({
        icon: 'success',
        title: 'ເຊື່ອມຕໍ່ Facebook ສຳເລັດ! 🎉',
        text: finalPageName
          ? `ເຊື່ອມຕໍ່ເພຈ "${finalPageName}" (ID: ${finalPageId}) ຮຽບຮ້ອຍແລ້ວ ກຳລັງດຶງຂໍ້ຄວາມລ່າສຸດ...`
          : `ບັນທຶກ Token ສຳເລັດ ກຳລັງຊິງຄ໌ຂໍ້ຄວາມລ່າສຸດ...`,
        timer: 2200,
        showConfirmButton: false,
      });

      syncedConvoOnceSetRef.current.clear();
      await syncFacebookMessages(false, newCfg);
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'ເຊື່ອມຕໍ່ Token ບໍ່ສຳເລັດ',
        text: err.message || 'ກະລຸນາກວດສອບ Token ແລ້ວລອງໃໝ່ອີກຄັ້ງ',
        confirmButtonColor: '#0d9488',
      });
    } finally {
      setVerifyingFbToken(false);
    }
  };

  const handleSelectDetectedPage = async (page: { id: string; name: string; access_token: string }) => {
    setVerifyingFbToken(true);
    try {
      const testRes = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/${page.id}/conversations?fields=id,updated_time&limit=1&access_token=${encodeURIComponent(page.access_token)}`,
        {},
        15_000
      );
      const testJson = await testRes.json();
      if (testJson?.error) {
        throw new Error(testJson.error.message);
      }
      const newCfg: FbChatConfig = {
        pageAccessToken: page.access_token,
        pageId: page.id,
        pageName: page.name,
        updatedAt: new Date().toISOString(),
      };
      await saveFbConfig(newCfg);
      setFbStatus('ok');
      setFbErrorDetail(null);
      setDetectedPages([]);
      setShowFbConfigModal(false);
      setFbTokenInput('');
      syncedConvoOnceSetRef.current.clear();
      await syncFacebookMessages(false, newCfg);
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'ເລືອກເພຈບໍ່ສຳເລັດ',
        text: err.message,
        confirmButtonColor: '#0d9488',
      });
    } finally {
      setVerifyingFbToken(false);
    }
  };

  // Request Notification Permission for Device Screen Popups
  const handleRequestPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      Swal.fire({
        icon: 'warning',
        title: 'ອຸປະກອນບໍ່ຮອງຮັບ',
        text: 'ບຣາວເຊີຂອງທ່ານບໍ່ຮອງຮັບລະບົບ Web Push Notification',
      });
      return;
    }

    try {
      const res = await Notification.requestPermission();
      setNotificationPermission(res);
      if (res === 'granted') {
        playNotificationSound();
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([200, 100, 200]);
          } catch {}
        }
        await showNativeNotification(
          '🔔 ເປີດແຈ້ງເຕືອນໜ້າຈໍສຳເລັດ!',
          'ລະບົບຈະເດັ້ງແຈ້ງເຕືອນເທິງໜ້າຈໍເໝືອນ Messenger ເມື່ອມີລູກຄ້າທັກມາ'
        );
        Swal.fire({
          icon: 'success',
          title: 'ເປີດແຈ້ງເຕືອນໜ້າຈໍແລ້ວ! 🎉',
          text: 'ລະບົບຈະເດັ້ງປັອບອັບເທິງໜ້າຈໍມືຖື (Heads-up Banner) ແລະ ມີສຽງເຕືອນທຸກຄັ້ງທີ່ລູກຄ້າສົ່ງຂໍ້ຄວາມຫາທ່ານ.',
          confirmButtonColor: '#0d9488',
        });
      } else if (res === 'denied') {
        Swal.fire({
          icon: 'error',
          title: 'ການແຈ້ງເຕືອນຖືກປິດຢູ່',
          html: `ກະລຸນາເຂົ້າໄປທີ່: <b>ການຕັ້ງຄ່າບຣາວເຊີ (Settings)</b> &rarr; <b>Site settings</b> &rarr; <b>Notifications</b> &rarr; ເລືອກ <b>Allow (ອະນຸຍາດ)</b> ເພື່ອໃຫ້ແຈ້ງເຕືອນເດັ້ງເທິງໜ້າຈໍ.`,
          confirmButtonColor: '#0d9488',
        });
      }
    } catch (err) {
      console.error('Request permission failed:', err);
    }
  };

  // Test Notification action with Native Device Popup
  const handleTestNotification = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission !== 'granted') {
        const res = await Notification.requestPermission().catch(() => 'default');
        setNotificationPermission(res as NotificationPermission);
      }
    }
    playNotificationSound();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([200, 100, 200]);
      } catch {}
    }

    await showNativeNotification(
      '🔔 ທົດສອບແຈ້ງເຕືອນໜ້າຈໍ!',
      'ຖ້າເຫັນຂໍ້ຄວາມນີ້ເດັ້ງເທິງໜ້າຈໍ ສະແດງວ່າລະບົບແຈ້ງເຕືອນພ້ອມໃຊ້ງານແລ້ວ! 🎉'
    );

    Swal.fire({
      icon: 'success',
      title: 'ທົດສອບແຈ້ງເຕືອນສຳເລັດ! 🔔',
      text:
        fbStatus === 'error'
          ? '⚠️ ສຽງແຈ້ງເຕືອນໃຊ້ໄດ້ປົກກະຕິ ແຕ່ Facebook Token ໝົດອາຍຸ! ກະລຸນາກົດປຸ່ມ "ຕໍ່ອາຍຸ Token" ດ້ານເທິງເພື່ອຮັບຂໍ້ຄວາມຈາກລູກຄ້າ.'
          : 'ລະບົບຈະມີສຽງດັງ, ສັ່ນເຕືອນ, ແລະ ເດັ້ງປັອບອັບເທິງໜ້າຈໍມືຖືທຸກຄັ້ງທີ່ລູກຄ້າທັກມາ.',
      timer: fbStatus === 'error' ? 4500 : 2500,
      showConfirmButton: fbStatus === 'error',
      confirmButtonText: '🔑 ຕັ້ງຄ່າ Token Facebook',
      confirmButtonColor: '#0d9488',
    }).then((res) => {
      if (res.isConfirmed && fbStatus === 'error') {
        setFbPageIdInput(fbConfigRef.current.pageId || DEFAULT_FB_PAGE_ID);
        setShowFbConfigModal(true);
      }
    });
  };

  // Handle opening a specific conversation (used by list click, SW notification click, and URL param)
  const handleOpenConversation = useCallback((convo: Conversation) => {
    selectedConvoIdRef.current = convo.id;
    setSelectedConvo({ ...convo, unread_count: 0 });
    setConversations((prev) =>
      prev.map((c) => (c.id === convo.id ? { ...c, unread_count: 0 } : c))
    );
    setMobileView('chat');

    if (typeof window !== 'undefined') {
      if (!window.history.state?.mobileChat) {
        window.history.pushState({ mobileChat: true, convoId: convo.id }, '');
      } else {
        window.history.replaceState({ mobileChat: true, convoId: convo.id }, '');
      }
    }

    if ((convo.unread_count || 0) > 0) {
      supabase.from('conversations').update({ unread_count: 0 }).eq('id', convo.id).then();
    }
  }, []);

  // Respond to externalConvoId from parent page (e.g. tapping notification banner or ?convoId=...)
  useEffect(() => {
    if (externalConvoId && conversations.length > 0) {
      const target = conversations.find((c) => c.id === externalConvoId);
      if (target) {
        handleOpenConversation(target);
        onClearExternalConvoId?.();
      }
    }
  }, [externalConvoId, conversations, handleOpenConversation, onClearExternalConvoId]);

  // Listen for Service Worker messages (clicking notification banner opens chat)
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const handleSwMsg = (event: MessageEvent) => {
        if (
          (event.data?.type === 'SELECT_CONVERSATION' || event.data?.type === 'NOTIFICATION_CLICK') &&
          event.data.convoId
        ) {
          onNavigateTabRef.current?.('chat');
          const target = conversationsRef.current.find((c) => c.id === event.data.convoId);
          if (target) {
            handleOpenConversation(target);
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMsg);
      return () => navigator.serviceWorker.removeEventListener('message', handleSwMsg);
    }
  }, [handleOpenConversation]);

  // Sync mobileView state with parent page
  useEffect(() => {
    onMobileViewChange?.(mobileView);
  }, [mobileView, onMobileViewChange]);

  // 1. Fetch Conversations from Supabase
  const fetchConversations = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .order('updated_at', { ascending: false });

      if (!error && data) {
        setConversations(data);
        setSelectedConvo((prev) => {
          if (prev) {
            const updated = data.find((c) => c.id === prev.id);
            if (!updated) return prev;
            if (
              prev.id === updated.id &&
              prev.last_message === updated.last_message &&
              prev.updated_at === updated.updated_at &&
              prev.unread_count === updated.unread_count &&
              prev.customer_name === updated.customer_name
            ) {
              return prev;
            }
            return updated;
          }
          if (typeof window !== 'undefined' && window.innerWidth >= 1024 && data.length > 0) {
            return data[0];
          }
          return null;
        });
      }
    } catch (err) {
      console.error('Error fetching conversations:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // 2. Fetch Latest 200 Messages for Selected Conversation (DESC + reverse prevents 1000-row cutoff!)
  const fetchMessages = useCallback(async (conversationId: string) => {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (!error && data) {
        const chronological = [...data].reverse();
        const seenMids = new Set<string>();
        const seenIds = new Set<string>();
        const deduped: Message[] = [];

        for (const m of chronological) {
          if (m.mid) {
            if (seenMids.has(m.mid)) continue;
            seenMids.add(m.mid);
          }
          if (m.id) {
            if (seenIds.has(m.id)) continue;
            seenIds.add(m.id);
          }

          const isDuplicateContent = deduped.some((prev) => {
            if (prev.sender_type !== m.sender_type || prev.text !== m.text) return false;
            const diffMs = Math.abs(new Date(prev.created_at).getTime() - new Date(m.created_at).getTime());
            return diffMs < 10000;
          });
          if (isDuplicateContent) continue;

          deduped.push(m);
        }

        setMessages((prev) => {
          if (
            prev.length === deduped.length &&
            prev.every((p, idx) => p.id === deduped[idx].id && p.mid === deduped[idx].mid && p.text === deduped[idx].text)
          ) {
            return prev;
          }
          return deduped;
        });
      }
    } catch (err) {
      console.error('Error fetching messages:', err);
    }
  }, []);

  // 3. Fetch Quick Reply Templates from OrderNotes
  const fetchQuickTemplates = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('notes')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        const filtered = filterNotesForCurrentShop(data);
        const mapped = (filtered as any[])
          .filter(
            (n) =>
              !n.title?.startsWith('___SYSTEM_') &&
              !n.title?.startsWith('___SHOP_') &&
              !n.title?.startsWith('___FB_')
          )
          .map((n) => ({
            id: n.id,
            title: n.title,
            content: n.content,
          }));
        if (mapped.length > 0) {
          setQuickTemplates([...mapped, ...DEFAULT_TEMPLATES]);
        }
      }
    } catch (err) {
      console.warn('Error fetching quick notes:', err);
    }
  }, []);

  // 4. Sync Facebook Graph API Directly
  const syncFacebookMessages = useCallback(
    async (silent = false, overrideCfg?: FbChatConfig) => {
      if (isSyncingFbRef.current) return;

      const activeCfg = overrideCfg || fbConfigRef.current;
      const token = activeCfg.pageAccessToken || '';
      const pageId = activeCfg.pageId || DEFAULT_FB_PAGE_ID;

      if (!token) {
        setFbStatus('missing');
        setFbErrorDetail('ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Facebook Page Access Token');
        if (!silent) {
          setFbPageIdInput(pageId);
          setShowFbConfigModal(true);
        }
        return;
      }

      isSyncingFbRef.current = true;
      if (!silent) setSyncingFb(true);

      const safePageId = String(pageId || '').trim();
      if (!/^\d{5,30}$/.test(safePageId)) {
        setFbStatus('error');
        setFbErrorDetail('Page ID ບໍ່ຖືກຕ້ອງ (ຕ້ອງເປັນຕົວເລກເທົ່ານັ້ນ)');
        isSyncingFbRef.current = false;
        if (!silent) setSyncingFb(false);
        return;
      }

      try {
        const res = await fetchWithTimeout(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(safePageId)}/conversations?fields=id,snippet,updated_time,unread_count,participants,messages.limit(40){id,message,created_time,from,attachments{id,mime_type,name,size,file_url,video_data,image_data},shares{link},tags}&limit=25&access_token=${encodeURIComponent(token)}`,
          {},
          20_000
        );
        const json = await res.json();

        if (!res.ok || json.error) {
          const errMsg = json?.error?.message || `Facebook API Error (${res.status})`;
          setFbStatus('error');
          setFbErrorDetail(errMsg);

          if (!silent) {
            const safeErrMsg = String(errMsg)
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;');
            const modalRes = await Swal.fire({
              icon: 'error',
              title: 'ດຶງຂໍ້ຄວາມ Facebook ບໍ່ສຳເລັດ!',
              html: `<div style="font-size:13px;line-height:1.6;text-align:left">
                <p><b>ສາເຫດຈາກ Facebook:</b></p>
                <p style="color:#e11d48;font-family:monospace;background:#fff1f2;padding:8px;border-radius:8px;margin:6px 0;">${safeErrMsg}</p>
                <p>ກະລຸນາກົດປຸ່ມ <b>"🔑 ຕໍ່ອາຍຸ Token Facebook"</b> ຂ້າງລຸ່ມເພື່ອເຊື່ອມຕໍ່ເພຈໃໝ່ທັນທີ.</p>
              </div>`,
              showCancelButton: true,
              confirmButtonText: '🔑 ຕໍ່ອາຍຸ Token Facebook',
              cancelButtonText: 'ປິດ',
              confirmButtonColor: '#0d9488',
            });
            if (modalRes.isConfirmed) {
              setFbPageIdInput(pageId);
              setShowFbConfigModal(true);
            }
          }
          return;
        }

        const resolvedPageId = safePageId;
        if (!Array.isArray(json.data)) return;

        setFbStatus('ok');
        setFbErrorDetail(null);

        // Batch-load all existing Facebook conversations in ONE query!
        const { data: existingFbConvos } = await supabase
          .from('conversations')
          .select('id, customer_id, customer_name, last_message, updated_at, unread_count')
          .eq('platform', 'facebook');

        const convoMap = new Map<string, any>();
        for (const c of existingFbConvos || []) {
          if (c.customer_id && !convoMap.has(c.customer_id)) {
            convoMap.set(c.customer_id, c);
          }
        }

        const newReadMids = new Set<string>();
        let missedOlderUnreadCount = 0;
        let missedOlderLatestConvoId: string | undefined;
        let missedOlderCustomerName = '';
        let anyDbChanges = false;

        for (const convo of json.data) {
          const customer =
            convo.participants?.data?.find((p: any) => p.id !== pageId) ||
            convo.participants?.data?.[0];
          const customerId = customer ? customer.id : convo.id;
          const customerName = customer ? customer.name : 'Facebook User';

          // Build clean preview for lastMsg (including attachment messages where snippet may be empty)
          const newestFbMsg = convo.messages?.data?.[0];
          let lastMsg = convo.snippet || newestFbMsg?.message || '';
          if (!lastMsg && newestFbMsg) {
            const topAtt = newestFbMsg.attachments?.data?.[0];
            if (topAtt?.video_data || topAtt?.mime_type?.startsWith('video')) lastMsg = '🎥 [ວິດີໂອ]';
            else if (topAtt?.image_data || newestFbMsg.shares?.data?.[0]?.link) lastMsg = '📷 [ຮູບພາບ]';
            else if (topAtt?.file_url) lastMsg = '📎 [ໄຟລ໌]';
          }
          const updatedTime = convo.updated_time || newestFbMsg?.created_time || new Date().toISOString();

          const existingConvo = convoMap.get(customerId);
          let convoId: string | undefined = existingConvo?.id;

          // Collect read receipts from tags even on fast path
          if (convo.messages?.data) {
            for (const m of convo.messages.data) {
              if (m.tags?.data?.some((t: any) => t.name === 'read')) {
                newReadMids.add(m.id);
              }
            }
          }

          // Fast path: if conversation already synced once in this session and nothing changed on Facebook, skip heavy DB scan!
          const fbTimeMs = new Date(updatedTime).getTime();
          const dbTimeMs = existingConvo?.updated_at ? new Date(existingConvo.updated_at).getTime() : 0;
          const isUnchanged =
            silent &&
            convoId &&
            syncedConvoOnceSetRef.current.has(convoId) &&
            existingConvo.last_message === lastMsg &&
            Math.abs(fbTimeMs - dbTimeMs) < 1000;

          if (isUnchanged) continue;

          // Ensure conversation row exists first so we have convoId
          if (!existingConvo || !convoId) {
            const { data: newConvo } = await supabase
              .from('conversations')
              .insert({
                platform: 'facebook',
                customer_id: customerId,
                customer_name: customerName,
                last_message: lastMsg,
                unread_count: 0,
                updated_at: updatedTime,
              })
              .select()
              .single();
            if (newConvo) {
              convoId = newConvo.id;
              convoMap.set(customerId, newConvo);
              anyDbChanges = true;
            }
          }

          if (!convoId) continue;

          // Batch-fetch existing messages for this conversation in ONE query (NO .maybeSingle()!)
          const { data: existingMsgs } = await supabase
            .from('messages')
            .select('id, mid, sender_type, text, created_at')
            .eq('conversation_id', convoId)
            .order('created_at', { ascending: false })
            .limit(150);

          const existingMidSet = new Set<string>();
          const unlinkedAgentMsgs: any[] = [];
          let latestAgentDbTime = 0;

          for (const em of existingMsgs || []) {
            if (em.mid) {
              existingMidSet.add(em.mid);
              // Seed notified set during initial mount so existing DB messages never re-notify
              if (!isInitialMountComplete.current) {
                notifiedMidsSet.current.add(em.mid);
              }
            } else if (em.sender_type === 'agent') {
              unlinkedAgentMsgs.push(em);
            }
            if (em.sender_type === 'agent' && em.created_at) {
              const t = new Date(em.created_at).getTime();
              if (t > latestAgentDbTime) latestAgentDbTime = t;
            }
          }

          let newlyInsertedCustomerCount = 0;
          const msgsToInsert: any[] = [];
          const customerNotificationsToFire: { msg: Partial<Message>; ageMs: number }[] = [];

          if (convo.messages?.data) {
            const chronologicalMsgs = [...convo.messages.data].reverse();
            for (const m of chronologicalMsgs) {
              if (!m.id || existingMidSet.has(m.id)) continue;

              const att = m.attachments?.data?.[0];
              const imgUrl = att?.image_data?.url;
              const videoUrl = att?.video_data?.url || (att?.mime_type?.startsWith('video') ? att?.file_url : null);
              const shareUrl = m.shares?.data?.[0]?.link;
              let msgText = m.message || m.text || '';
              if (!msgText) {
                if (videoUrl) msgText = `[ວິດີໂອ] ${videoUrl}`;
                else if (imgUrl) msgText = `[ຮູບພາບ] ${imgUrl}`;
                else if (shareUrl) msgText = `[ຮູບພາບ] ${shareUrl}`;
                else if (att?.file_url) msgText = `[ໄຟລ໌] ${att.file_url}`;
              }
              if (!msgText) continue;

              const isFromPage = m.from?.id === resolvedPageId;

              // Link agent message sent from app that didn't have mid yet
              if (isFromPage) {
                const matchIdx = unlinkedAgentMsgs.findIndex((u) => u.text === msgText);
                if (matchIdx !== -1) {
                  const matched = unlinkedAgentMsgs.splice(matchIdx, 1)[0];
                  await supabase.from('messages').update({ mid: m.id }).eq('id', matched.id);
                  existingMidSet.add(m.id);
                  continue;
                }
              }

              const msgCreatedAt = m.created_time || new Date().toISOString();
              existingMidSet.add(m.id);
              msgsToInsert.push({
                conversation_id: convoId,
                sender_type: isFromPage ? 'agent' : 'customer',
                text: msgText,
                mid: m.id,
                created_at: msgCreatedAt,
              });

              if (isFromPage) {
                const t = new Date(msgCreatedAt).getTime();
                if (t > latestAgentDbTime) latestAgentDbTime = t;
              } else {
                newlyInsertedCustomerCount++;
                const ageMs = Math.max(0, Date.now() - new Date(msgCreatedAt).getTime());
                customerNotificationsToFire.push({
                  msg: {
                    id: m.id,
                    mid: m.id,
                    conversation_id: convoId,
                    sender_type: 'customer',
                    text: msgText,
                    created_at: msgCreatedAt,
                  },
                  ageMs,
                });
              }
            }
          }

          if (msgsToInsert.length > 0) {
            await supabase.from('messages').insert(msgsToInsert);
            anyDbChanges = true;
          }

          // Calculate accurate unread customer count!
          let consecutiveFbCustomerMsgs = 0;
          let latestFbCustomerTime = 0;
          if (convo.messages?.data) {
            for (const m of convo.messages.data) {
              if (m.from?.id === resolvedPageId) break;
              consecutiveFbCustomerMsgs++;
              const ct = m.created_time ? new Date(m.created_time).getTime() : 0;
              if (ct > latestFbCustomerTime) latestFbCustomerTime = ct;
            }
          }

          let targetUnread = consecutiveFbCustomerMsgs;

          if (selectedConvoIdRef.current === convoId) {
            targetUnread = 0;
          } else if (latestAgentDbTime > 0 && latestFbCustomerTime > 0 && latestAgentDbTime > latestFbCustomerTime + 2000) {
            // Agent already replied via app AFTER the customer's latest FB message
            targetUnread = 0;
          } else if (
            existingConvo &&
            (existingConvo.unread_count || 0) === 0 &&
            newlyInsertedCustomerCount === 0 &&
            fbTimeMs <= dbTimeMs + 1000
          ) {
            // Admin already opened & read this conversation earlier and no new customer message arrived
            targetUnread = 0;
          }

          if (
            !existingConvo ||
            existingConvo.customer_name !== customerName ||
            existingConvo.last_message !== lastMsg ||
            Math.abs(fbTimeMs - dbTimeMs) >= 1000 ||
            (existingConvo.unread_count || 0) !== targetUnread
          ) {
            await supabase
              .from('conversations')
              .update({
                customer_name: customerName,
                last_message: lastMsg,
                updated_at: updatedTime,
                unread_count: targetUnread,
              })
              .eq('id', convoId);
            anyDbChanges = true;
          }

          syncedConvoOnceSetRef.current.add(convoId);

          // Fire notifications for newly discovered unread customer messages!
          if (targetUnread > 0 && customerNotificationsToFire.length > 0) {
            for (const item of customerNotificationsToFire) {
              if (item.ageMs <= 30 * 60 * 1000) {
                // Recent message (within 30 mins): fire individual rich notification even if clock is slightly skewed!
                triggerNotificationRef.current(item.msg, customerName, true);
              } else if (isInitialMountComplete.current || !silent) {
                // Older unread message discovered after reconnecting token or waking phone
                missedOlderUnreadCount++;
                if (!missedOlderLatestConvoId) {
                  missedOlderLatestConvoId = convoId;
                  missedOlderCustomerName = customerName;
                }
              }
            }
          }
        }

        // If missed older unread messages were pulled in (e.g. after fixing FB Token or waking phone after hours), fire 1 clean summary alert!
        if (missedOlderUnreadCount > 0) {
          triggerNotificationRef.current(
            {
              id: `missed-summary-${Date.now()}`,
              conversation_id: missedOlderLatestConvoId,
              sender_type: 'customer',
              text: `ດຶງຂໍ້ຄວາມໃໝ່ທີ່ຍັງບໍ່ໄດ້ອ່ານ ${missedOlderUnreadCount} ຂໍ້ຄວາມ!`,
              created_at: new Date().toISOString(),
            },
            missedOlderCustomerName || 'Facebook Messenger',
            true
          );
        }

        if (newReadMids.size > 0) {
          setReadMids((prev) => {
            let changed = false;
            for (const id of newReadMids) {
              if (!prev.has(id)) {
                changed = true;
                break;
              }
            }
            if (!changed) return prev;
            return new Set([...prev, ...newReadMids]);
          });
        }

        setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        if (anyDbChanges || !silent) {
          await fetchConversations();
          if (selectedConvoIdRef.current) {
            await fetchMessages(selectedConvoIdRef.current);
          }
        }
      } catch (err: any) {
        console.warn('Sync FB error:', err);
        if (!silent) {
          Swal.fire({
            icon: 'warning',
            title: 'ການເຊື່ອມຕໍ່ຂັດຂ້ອງ',
            text: err?.message || 'ບໍ່ສາມາດເຊື່ອມຕໍ່ Facebook API ໄດ້ໃນຂະນະນີ້',
          });
        }
      } finally {
        isSyncingFbRef.current = false;
        if (!silent) setSyncingFb(false);
      }
    },
    [fetchConversations, fetchMessages]
  );

  // Initial startup & background polling
  useEffect(() => {
    let active = true;

    const boot = async () => {
      await fetchConversations();
      fetchQuickTemplates();
      const cfg = await loadRemoteFbConfig();
      if (!active) return;
      await syncFacebookMessages(true, cfg);
      if (active) {
        isInitialMountComplete.current = true;
      }
    };

    boot();

    const safetyInitTimer = setTimeout(() => {
      isInitialMountComplete.current = true;
    }, 3500);

    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('tiktok_connected');
      if (saved === 'true') setIsTikTokConnected(true);

      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');
      const state = urlParams.get('state');
      if (code && state === 'tiktok_connect') {
        localStorage.setItem('tiktok_connected', 'true');
        setIsTikTokConnected(true);
        Swal.fire({
          icon: 'success',
          title: 'ເຊື່ອມຕໍ່ TikTok ສຳເລັດແລ້ວ! 🎉',
          text: 'ບັນຊີ TikTok ຖືກເຊື່ອມຕໍ່ຮຽບຮ້ອຍແລ້ວ.',
          confirmButtonColor: '#0d9488',
        });
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission()
          .then((p) => setNotificationPermission(p))
          .catch(() => {});
      }
    }

    const interval = setInterval(() => {
      if (!isActive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      syncFacebookMessages(true);
    }, 12_000);

    const handleFocus = () => {
      if (!isActive) return;
      syncFacebookMessages(true);
      if (typeof document !== 'undefined') {
        document.title = document.title.replace(/^\(🔔\s*ຂໍ້ຄວາມໃໝ່\)\s*/, '');
      }
    };
    window.addEventListener('focus', handleFocus);
    const handleVisibility = () => {
      if (!isActive) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadRemoteFbConfig().then((cfg) => syncFacebookMessages(true, cfg));
        document.title = document.title.replace(/^\(🔔\s*ຂໍ້ຄວາມໃໝ່\)\s*/, '');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      clearInterval(interval);
      clearTimeout(safetyInitTimer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isActive, fetchConversations, fetchQuickTemplates, loadRemoteFbConfig, syncFacebookMessages]);

  // Track conversation change and scroll to bottom
  useEffect(() => {
    if (selectedConvo) {
      fetchMessages(selectedConvo.id);
      if ((selectedConvo.unread_count || 0) > 0) {
        supabase
          .from('conversations')
          .update({ unread_count: 0 })
          .eq('id', selectedConvo.id)
          .then();
        setSelectedConvo((prev) => (prev ? { ...prev, unread_count: 0 } : null));
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConvo.id ? { ...c, unread_count: 0 } : c))
        );
      }
      if (selectedConvo.id !== prevConvoIdRef.current) {
        prevConvoIdRef.current = selectedConvo.id;
        isAtBottomRef.current = true;
        setTimeout(() => {
          if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
          }
        }, 60);
      }
    } else {
      prevConvoIdRef.current = null;
      setMessages([]);
    }
  }, [selectedConvo?.id, fetchMessages]);

  const handleMessagesScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    isAtBottomRef.current = scrollHeight - scrollTop - clientHeight < 80;
  };

  const lastMsgId = messages.length > 0 ? messages[messages.length - 1].id || '' : '';
  useEffect(() => {
    if (isAtBottomRef.current && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages.length, lastMsgId]);

  // Realtime Supabase Subscription active ONLY while Chat tab is open
  useEffect(() => {
    if (!isActive) return;
    const channel = supabase
      .channel('chat_realtime_stream')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newMsg = payload.new as Message;
            if (newMsg.sender_type === 'customer') {
              triggerNotificationRef.current(newMsg);
            }
            if (selectedConvoIdRef.current && newMsg.conversation_id === selectedConvoIdRef.current) {
              setMessages((prev) => {
                if (prev.some((m) => m.id === newMsg.id || (newMsg.mid && m.mid === newMsg.mid))) {
                  return prev;
                }
                return [...prev, newMsg];
              });
            }
          }
          fetchConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          fetchConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes' },
        (payload) => {
          const row = payload.new as any;
          if (row?.title === FB_CONFIG_NOTE_TITLE && row?.content) {
            try {
              const parsed = JSON.parse(row.content);
              if (parsed?.pageAccessToken && parsed.pageAccessToken !== fbConfigRef.current.pageAccessToken) {
                const nextCfg: FbChatConfig = {
                  pageAccessToken: parsed.pageAccessToken,
                  pageId: parsed.pageId || DEFAULT_FB_PAGE_ID,
                  pageName: parsed.pageName || '',
                  updatedAt: parsed.updatedAt,
                };
                fbConfigRef.current = nextCfg;
                setFbConfig(nextCfg);
                if (typeof window !== 'undefined') {
                  localStorage.setItem(FB_CONFIG_STORAGE_KEY, JSON.stringify(nextCfg));
                }
                syncedConvoOnceSetRef.current.clear();
                syncFacebookMessages(true, nextCfg);
              }
            } catch {}
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isActive, fetchConversations, syncFacebookMessages]);

  // Send message as Agent (Text) — Validates Facebook API response so failed sends are NEVER hidden!
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || !selectedConvo || sending || isSendingRef.current) return;

    isSendingRef.current = true;
    const prevInput = inputText;
    setInputText('');
    setSending(true);

    try {
      let fbMid: string | null = null;
      const activeToken = fbConfigRef.current.pageAccessToken || '';

      if (
        selectedConvo.platform === 'facebook' &&
        !selectedConvo.customer_id.startsWith('demo_')
      ) {
        if (!activeToken) {
          throw new Error('ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Facebook Page Access Token');
        }

        const fbRes = await fetchWithTimeout(
          `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(activeToken)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { id: selectedConvo.customer_id },
              message: { text },
            }),
          },
          15_000
        );
        const fbData = await fbRes.json();

        if (!fbRes.ok || fbData?.error) {
          const errCode = fbData?.error?.code;
          const errMsg = fbData?.error?.message || 'Facebook Messenger ປະຕິເສດການສົ່ງຂໍ້ຄວາມ';
          if (errCode === 190 || errCode === 200) {
            setFbStatus('error');
            setFbErrorDetail(errMsg);
          }
          throw new Error(
            errCode === 10
              ? 'ເກີນກຳນົດ 24 ຊົ່ວໂມງຂອງ Facebook Messenger (ກະລຸນາກົດປຸ່ມ Messenger ↗ ດ້ານເທິງເພື່ອຕອບໃນແອັບໂດຍກົງ)'
              : `ສົ່ງເຂົ້າ Facebook ບໍ່ສຳເລັດ: ${errMsg}`
          );
        }

        if (fbData?.message_id) {
          fbMid = fbData.message_id;
        }
      }

      const { data: newMsg, error: msgError } = await supabase
        .from('messages')
        .insert({
          conversation_id: selectedConvo.id,
          sender_type: 'agent',
          text,
          mid: fbMid || null,
        })
        .select()
        .single();

      if (msgError) throw msgError;

      const nowIso = new Date().toISOString();
      await supabase
        .from('conversations')
        .update({
          last_message: text,
          unread_count: 0,
          updated_at: nowIso,
        })
        .eq('id', selectedConvo.id);

      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConvo.id
            ? { ...c, last_message: text, unread_count: 0, updated_at: nowIso }
            : c
        )
      );
      setSelectedConvo((prev) =>
        prev ? { ...prev, last_message: text, unread_count: 0, updated_at: nowIso } : null
      );

      if (newMsg) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || (fbMid && m.mid === fbMid))) return prev;
          return [...prev, newMsg];
        });
        isAtBottomRef.current = true;
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }
    } catch (err: any) {
      console.error('Error sending message:', err);
      if (!textToSend) setInputText(prevInput || text);
      Swal.fire({
        icon: 'error',
        title: 'ບໍ່ສາມາດສົ່ງຂໍ້ຄວາມໄດ້',
        text: err.message,
        showCancelButton: fbStatus === 'error',
        confirmButtonText: fbStatus === 'error' ? '🔑 ຕໍ່ອາຍຸ Token Facebook' : 'ຕົກລົງ',
        cancelButtonText: 'ປິດ',
        confirmButtonColor: '#0d9488',
      }).then((r) => {
        if (r.isConfirmed && fbStatus === 'error') {
          setFbPageIdInput(fbConfigRef.current.pageId || DEFAULT_FB_PAGE_ID);
          setShowFbConfigModal(true);
        }
      });
    } finally {
      setSending(false);
      isSendingRef.current = false;
    }
  };

  // Send Image as Agent — Validates Facebook API response!
  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConvo || uploadingImage || isSendingRef.current) return;

    e.target.value = '';

    isSendingRef.current = true;
    setUploadingImage(true);
    try {
      const uploadedUrl = await uploadImageDirect(file);
      if (!uploadedUrl) {
        throw new Error('ບໍ່ສາມາດອັບໂຫຼດຮູບພາບໄດ້');
      }

      const imageMsgText = `[ຮູບພາບ] ${uploadedUrl}`;
      let fbMid: string | null = null;
      const activeToken = fbConfigRef.current.pageAccessToken || '';

      if (
        selectedConvo.platform === 'facebook' &&
        !selectedConvo.customer_id.startsWith('demo_')
      ) {
        if (!activeToken) {
          throw new Error('ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Facebook Page Access Token');
        }
        const fbRes = await fetchWithTimeout(
          `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(activeToken)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { id: selectedConvo.customer_id },
              message: {
                attachment: {
                  type: 'image',
                  payload: { url: uploadedUrl, is_reusable: true },
                },
              },
            }),
          },
          15_000
        );
        const fbData = await fbRes.json();
        if (!fbRes.ok || fbData?.error) {
          const errCode = fbData?.error?.code;
          const errMsg = fbData?.error?.message || 'Facebook ປະຕິເສດການສົ່ງຮູບພາບ';
          if (errCode === 190 || errCode === 200) {
            setFbStatus('error');
            setFbErrorDetail(errMsg);
          }
          throw new Error(`ສົ່ງຮູບເຂົ້າ Facebook ບໍ່ສຳເລັດ: ${errMsg}`);
        }
        if (fbData?.message_id) {
          fbMid = fbData.message_id;
        }
      }

      const { data: newMsg, error: msgError } = await supabase
        .from('messages')
        .insert({
          conversation_id: selectedConvo.id,
          sender_type: 'agent',
          text: imageMsgText,
          mid: fbMid || null,
        })
        .select()
        .single();

      if (msgError) throw msgError;

      const nowIso = new Date().toISOString();
      await supabase
        .from('conversations')
        .update({
          last_message: '📷 [ຮູບພາບ]',
          unread_count: 0,
          updated_at: nowIso,
        })
        .eq('id', selectedConvo.id);

      if (newMsg) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || (fbMid && m.mid === fbMid))) return prev;
          return [...prev, newMsg];
        });
        isAtBottomRef.current = true;
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }
    } catch (err: any) {
      console.error('Upload image error:', err);
      Swal.fire({
        icon: 'error',
        title: 'ສົ່ງຮູບພາບລົ້ມເຫຼວ',
        text: err.message || 'ກະລຸນາລອງໃໝ່ອີກຄັ້ງ',
      });
    } finally {
      setUploadingImage(false);
      isSendingRef.current = false;
    }
  };

  // Quick Action: Create Order for this Customer
  const handleCreateOrderForCustomer = () => {
    if (!selectedConvo) return;
    if (typeof window !== 'undefined') {
      localStorage.setItem('quickOrderCustomer', selectedConvo.customer_name);
    }
    if (onNavigateTab) {
      onNavigateTab('add');
    }
  };

  // Delete Conversation
  const handleDeleteConversation = async (convo: Conversation) => {
    const result = await Swal.fire({
      title: 'ຕ້ອງການລຶບແຊັດນີ້ແທ້ບໍ່?',
      text: `ແຊັດກັບ "${convo.customer_name}" ຈະຖືກລຶບອອກຈາກລະບົບ`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ແມ່ນ, ລຶບເລີຍ',
      cancelButtonText: 'ຍົກເລີກ',
    });

    if (!result.isConfirmed) return;

    try {
      await supabase.from('messages').delete().eq('conversation_id', convo.id);
      await supabase.from('conversations').delete().eq('id', convo.id);

      selectedConvoIdRef.current = null;
      setSelectedConvo(null);
      setMobileView('list');
      await fetchConversations();

      Swal.fire({
        icon: 'success',
        title: 'ລຶບແຊັດຮຽບຮ້ອຍແລ້ວ',
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err: any) {
      console.error('Error deleting chat:', err);
      Swal.fire({
        icon: 'error',
        title: 'ບໍ່ສາມາດລຶບໄດ້',
        text: err.message,
      });
    }
  };

  // Connect TikTok OAuth
  const handleConnectTikTok = () => {
    const clientKey = (process.env.NEXT_PUBLIC_TIKTOK_CLIENT_KEY || '').trim();
    if (!clientKey) {
      Swal.fire({
        icon: 'info',
        title: 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ TikTok Client Key',
        text: 'ກະລຸນາຕັ້ງຄ່າ NEXT_PUBLIC_TIKTOK_CLIENT_KEY ໃນລະບົບກ່ອນເຊື່ອມຕໍ່',
        confirmButtonColor: '#0d9488',
      });
      return;
    }
    const redirectUri = typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://myshop-preorder.firebaseapp.com/';
    const authUrl = `https://www.tiktok.com/v2/auth/authorize/?client_key=${encodeURIComponent(clientKey)}&scope=user.info.basic&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&state=tiktok_connect`;
    window.location.href = authUrl;
  };

  // Create New Conversation (WhatsApp / TikTok / Facebook)
  const handleCreateNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerName.trim() || !newCustomerId.trim() || creatingChat) return;

    setCreatingChat(true);
    try {
      let formattedId = newCustomerId.trim();
      if (newChatPlatform === 'whatsapp') {
        let cleanPhone = formattedId.replace(/[^0-9]/g, '');
        if (cleanPhone.startsWith('020')) {
          cleanPhone = '856' + cleanPhone.substring(1);
        } else if (cleanPhone.startsWith('20') && cleanPhone.length === 10) {
          cleanPhone = '856' + cleanPhone;
        } else if (!cleanPhone.startsWith('856') && cleanPhone.length >= 8) {
          cleanPhone = '85620' + cleanPhone;
        }
        formattedId = cleanPhone;
      } else if (newChatPlatform === 'tiktok') {
        if (!formattedId.startsWith('@')) {
          formattedId = `@${formattedId}`;
        }
      }

      const nowIso = new Date().toISOString();
      const initialText =
        newInitialMsg.trim() ||
        (newChatPlatform === 'whatsapp'
          ? 'ເລີ່ມຕົ້ນການສົນທະນາຜ່ານ WhatsApp'
          : newChatPlatform === 'tiktok'
          ? 'ເລີ່ມຕົ້ນການສົນທະນາຜ່ານ TikTok'
          : 'ເລີ່ມຕົ້ນການສົນທະນາ');

      const { data: newConvo, error: convoErr } = await supabase
        .from('conversations')
        .insert({
          platform: newChatPlatform,
          customer_id: formattedId,
          customer_name: newCustomerName.trim(),
          last_message: initialText,
          unread_count: 0,
          updated_at: nowIso,
        })
        .select()
        .single();

      if (convoErr) throw convoErr;

      if (newConvo && newInitialMsg.trim()) {
        await supabase.from('messages').insert({
          conversation_id: newConvo.id,
          sender_type: 'agent',
          text: newInitialMsg.trim(),
          created_at: nowIso,
        });
      }

      setShowNewChatModal(false);
      setNewCustomerName('');
      setNewCustomerId('');
      setNewInitialMsg('');

      await fetchConversations();
      if (newConvo) {
        handleOpenConversation(newConvo);
      }

      Swal.fire({
        icon: 'success',
        title: 'ສ້າງແຊັດສຳເລັດ!',
        text: `ເລີ່ມຕົ້ນແຊັດກັບ ${newCustomerName} ຮຽບຮ້ອຍ`,
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (err: any) {
      console.error('Error creating chat:', err);
      Swal.fire({
        icon: 'error',
        title: 'ບໍ່ສາມາດສ້າງແຊັດໄດ້',
        text: err.message,
      });
    } finally {
      setCreatingChat(false);
    }
  };

  // Copy message text
  const handleCopyText = (text: string, id: string) => {
    const clean = text.replace(/\[ຮູບພາບ\]\s*/g, '');
    void copyToClipboard(clean);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Format conversation timestamp clearly (shows DD/MM if not today so stale dates are immediately obvious!)
  const formatConvoTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const isToday =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();

    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (isToday) return timeStr;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm} ${timeStr}`;
  };

  // Render message bubble with photo and video support
  const renderMessageBubble = (msg: Message) => {
    const videoTagMatch = msg.text.match(/\[ວິດີໂອ\]\s*(https?:\/\/[^\s]+)/i);
    const videoDirectMatch = !videoTagMatch
      ? msg.text.match(/(https?:\/\/[^\s]+(?:\.mp4|\.mov|\.webm|[?&]mime_type=video)[^\s]*)/i)
      : null;
    const videoUrl = videoTagMatch ? videoTagMatch[1] : videoDirectMatch ? videoDirectMatch[1] : null;
    const hasVideo = Boolean(videoUrl);

    const imgTagMatch = msg.text.match(/\[ຮູບພາບ\]\s*(https?:\/\/[^\s]+)/i);
    const imgDirectMatch =
      !imgTagMatch && !hasVideo
        ? msg.text.match(/(https?:\/\/[^\s]+(?:\.png|\.jpe?g|\.webp|\.gif|\bcdn\b|\bfbcdn\b)[^\s]*)/i)
        : null;
    const imageUrl = imgTagMatch ? imgTagMatch[1] : imgDirectMatch ? imgDirectMatch[1] : null;
    const hasImage = Boolean(imageUrl) && imageUrl !== videoUrl;

    let cleanText = msg.text
      .replace(/\[ວິດີໂອ\]\s*(https?:\/\/[^\s]+)?/gi, '')
      .replace(/\[ຮູບພາບ\]\s*(https?:\/\/[^\s]+)?/gi, '')
      .replace(/\[ໄຟລ໌\]\s*(https?:\/\/[^\s]+)?/gi, '');
    if (videoUrl) cleanText = cleanText.replace(videoUrl, '');
    if (imageUrl) cleanText = cleanText.replace(imageUrl, '');
    cleanText = cleanText.trim();

    return (
      <div className="space-y-1.5">
        {hasVideo && videoUrl && (
          <div className="relative group overflow-hidden rounded-2xl bg-black max-w-full sm:max-w-sm shadow-md border border-black/10">
            <video
              src={videoUrl}
              controls
              playsInline
              preload="metadata"
              className="max-h-72 w-full rounded-2xl object-contain bg-black"
            />
          </div>
        )}
        {hasImage && imageUrl && (
          <div className="relative group overflow-hidden rounded-xl">
            <img
              src={imageUrl}
              alt="ຮູບພາບແຊັດ"
              className="max-h-56 max-w-full rounded-xl object-cover cursor-pointer hover:scale-102 transition-transform shadow-xs"
              onClick={() => {
                Swal.fire({
                  imageUrl,
                  imageAlt: 'ຮູບພາບຂະໜາດເຕັມ',
                  showConfirmButton: false,
                  showCloseButton: true,
                  background: '#0f172a',
                });
              }}
            />
          </div>
        )}
        {cleanText && <p className="whitespace-pre-wrap leading-relaxed">{cleanText}</p>}
      </div>
    );
  };

  // Filter conversations
  const filteredConversations = conversations.filter((c) => {
    if (filterPlatform !== 'all' && c.platform !== filterPlatform) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = c.customer_name?.toLowerCase().includes(q);
      const matchMsg = c.last_message?.toLowerCase().includes(q);
      return matchName || matchMsg;
    }
    return true;
  });

  const getPlatformIcon = (platform: string, className = 'w-3.5 h-3.5') => {
    switch (platform) {
      case 'facebook':
        return (
          <svg className={`${className} fill-[#1877F2]`} viewBox="0 0 24 24">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          </svg>
        );
      case 'whatsapp':
        return (
          <svg className={`${className} fill-[#25D366]`} viewBox="0 0 24 24">
            <path d="M12.031 0C5.396 0 0 5.395 0 12.03c0 2.119.553 4.185 1.603 6.007L.062 24l6.128-1.608A12.007 12.007 0 0012.031 24c6.634 0 12.03-5.395 12.03-12.03S18.665 0 12.031 0zm-.005 21.977a9.92 9.92 0 01-5.06-1.385l-.363-.216-3.76.986.999-3.664-.236-.376A9.914 9.914 0 012.057 12.03c0-5.5 4.475-9.975 9.969-9.975 5.495 0 9.97 4.475 9.97 9.975 0 5.5-4.475 9.975-9.97 9.975z" />
          </svg>
        );
      case 'tiktok':
        return (
          <svg className={`${className} fill-current text-slate-900 dark:text-white`} viewBox="0 0 24 24">
            <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-1.01-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.15 1.15 2.06 2.29 2.24.79.14 1.62-.02 2.3-.43.76-.46 1.25-1.28 1.34-2.17.07-.8.04-1.6.04-2.4V.02z" />
          </svg>
        );
      default:
        return <span>💬</span>;
    }
  };

  // Mobile Hardware & Gesture Back Button Handling
  const handleBackToList = () => {
    if (typeof window !== 'undefined' && window.history.state?.mobileChat) {
      window.history.back();
    } else {
      setMobileView('list');
      selectedConvoIdRef.current = null;
      setSelectedConvo(null);
    }
  };

  const openNewChatModal = () => {
    setShowNewChatModal(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({ modal: 'newChat' }, '');
    }
  };

  const closeNewChatModal = () => {
    if (typeof window !== 'undefined' && window.history.state?.modal === 'newChat') {
      window.history.back();
    } else {
      setShowNewChatModal(false);
    }
  };

  const openQuickReplies = () => {
    setShowQuickReplies(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({ drawer: 'quickReplies' }, '');
    }
  };

  const closeQuickReplies = () => {
    if (typeof window !== 'undefined' && window.history.state?.drawer === 'quickReplies') {
      window.history.back();
    } else {
      setShowQuickReplies(false);
    }
  };

  const toggleQuickReplies = () => {
    if (showQuickReplies) {
      closeQuickReplies();
    } else {
      openQuickReplies();
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = () => {
      if (showFbConfigModal) {
        setShowFbConfigModal(false);
        return;
      }
      if (showNewChatModal) {
        setShowNewChatModal(false);
        return;
      }
      if (showQuickReplies) {
        setShowQuickReplies(false);
        return;
      }
      if (mobileView === 'chat') {
        setMobileView('list');
        selectedConvoIdRef.current = null;
        setSelectedConvo(null);
        return;
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [mobileView, showNewChatModal, showQuickReplies, showFbConfigModal]);

  const activePageId = fbConfig.pageId || DEFAULT_FB_PAGE_ID;

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col rounded-2xl sm:rounded-3xl overflow-hidden bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xl backdrop-blur-2xl">
      <div className="flex-1 min-h-0 h-full flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
        {/* ─── LEFT: CONVERSATIONS LIST ─── */}
        <div
          className={`lg:col-span-4 h-full min-h-0 flex flex-col border-r border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/60 ${
            mobileView === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* List Header */}
          <div className="shrink-0 p-3 sm:p-3.5 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                  ລາຍການແຊັດ
                </h2>
                {fbStatus === 'error' || fbStatus === 'missing' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFbPageIdInput(activePageId);
                      setShowFbConfigModal(true);
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold border border-rose-500/30 cursor-pointer hover:bg-rose-500/25 shrink-0"
                    title="ກົດເພື່ອຕໍ່ອາຍຸ Facebook Token"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                    <span>FB ຂາດເຊື່ອມຕໍ່</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFbPageIdInput(activePageId);
                      setShowFbConfigModal(true);
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold border border-emerald-500/20 cursor-pointer hover:bg-emerald-500/20 shrink-0"
                    title="ສະຖານະການເຊື່ອມຕໍ່ Facebook (ກົດເພື່ອຕັ້ງຄ່າ Token)"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Realtime</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {lastSyncTime && (
                  <span className="text-[10px] text-slate-400 hidden sm:inline">
                    {lastSyncTime}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFbPageIdInput(activePageId);
                    setShowFbConfigModal(true);
                  }}
                  title="ຕັ້ງຄ່າ / ຕໍ່ອາຍຸ Facebook Page Token"
                  className={`p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 flex items-center justify-center text-xs font-semibold ${
                    fbStatus === 'error' || fbStatus === 'missing'
                      ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800 animate-pulse'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
                  }`}
                >
                  <span className="leading-none">🔑</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestNotification}
                  title="ທົດສອບສຽງແຈ້ງເຕືອນ / ເປີດການແຈ້ງເຕືອນ"
                  className="p-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800 transition-all cursor-pointer active:scale-95 flex items-center justify-center text-xs font-semibold"
                >
                  <span className="leading-none">🔔</span>
                </button>

                <button
                  onClick={openNewChatModal}
                  className="px-2 py-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-xs transition-all cursor-pointer active:scale-95 flex items-center gap-1 text-[11px] font-bold"
                  title="ສ້າງແຊັດໃໝ່ (WhatsApp, TikTok, Facebook)"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                  </svg>
                  <span>ແຊັດໃໝ່</span>
                </button>

                <button
                  onClick={() => syncFacebookMessages(false)}
                  disabled={syncingFb}
                  title="ກົດເພື່ອຊິງຄ໌ຂໍ້ຄວາມຈາກ Facebook Messenger"
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-950/40 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 transition-all cursor-pointer active:scale-95 disabled:opacity-50 flex items-center gap-1 text-[11px] font-semibold"
                >
                  <svg
                    className={`w-3.5 h-3.5 ${syncingFb ? 'animate-spin text-teal-600' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  <span className="text-[10px]">{syncingFb ? 'ຊິງຄ໌...' : 'ຊິງຄ໌'}</span>
                </button>
              </div>
            </div>

            {/* Search Box */}
            <div className="relative">
              <input
                type="text"
                placeholder="ຄົ້ນຫາຊື່ລູກຄ້າ ຫຼື ຂໍ້ຄວາມ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              <svg className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Platform Filter Tabs & Status */}
            <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5 scrollbar-none">
              <div className="flex gap-1">
                {(['all', 'facebook', 'whatsapp', 'tiktok'] as const).map((p) => {
                  const listForTab =
                    p === 'all' ? conversations : conversations.filter((c) => c.platform === p);
                  const count = listForTab.length;
                  const unreadInTab = listForTab.reduce((s, c) => s + (Number(c.unread_count) || 0), 0);
                  return (
                    <button
                      key={p}
                      onClick={() => setFilterPlatform(p)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer active:scale-95 ${
                        filterPlatform === p
                          ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <span>
                        {p === 'all' ? 'ທັງໝົດ' : p === 'facebook' ? 'Facebook' : p === 'whatsapp' ? 'WhatsApp' : 'TikTok'}
                      </span>
                      {unreadInTab > 0 ? (
                        <span className="text-[9px] px-1.5 py-0.2 rounded-full font-black bg-rose-500 text-white shadow-2xs">
                          {unreadInTab} ໃໝ່
                        </span>
                      ) : count > 0 ? (
                        <span
                          className={`text-[9px] px-1 py-0.2 rounded-full font-black ${
                            filterPlatform === p
                              ? 'bg-white/25 text-white'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {filterPlatform === 'tiktok' && (
                <button
                  type="button"
                  onClick={handleConnectTikTok}
                  className={`px-2 py-1 text-[10px] font-bold rounded-lg shrink-0 transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                    isTikTokConnected
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-black text-white hover:bg-slate-800 shadow-2xs'
                  }`}
                >
                  <span>{isTikTokConnected ? '✔ ເຊື່ອມຕໍ່ແລ້ວ' : '🎵 ເຊື່ອມ TikTok'}</span>
                </button>
              )}
            </div>
          </div>

          {/* CRITICAL BANNER: Facebook Token Disconnected / Expired */}
          {(fbStatus === 'error' || fbStatus === 'missing') && (
            <div className="mx-3 mt-2 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800 space-y-2 shadow-xs">
              <div className="flex items-start gap-2">
                <span className="text-base shrink-0 leading-none mt-0.5">⚠️</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] font-black text-rose-800 dark:text-rose-200 leading-snug">
                    Facebook Token ໝົດອາຍຸ / ຖືກຍົກເລີກສິດ!
                  </p>
                  <p className="text-[10px] text-rose-600 dark:text-rose-300/90 mt-0.5 leading-relaxed break-words">
                    ຂໍ້ຄວາມໃໝ່ຈາກລູກຄ້າ Facebook ບໍ່ສາມາດດຶງເຂົ້າມາໄດ້ ({fbErrorDetail || 'OAuthException'}). ກະລຸນາກົດປຸ່ມຂ້າງລຸ່ມເພື່ອໃສ່ Token ໃໝ່.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFbPageIdInput(activePageId);
                  setShowFbConfigModal(true);
                }}
                className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold shadow-sm active:scale-98 cursor-pointer transition-all flex items-center justify-center gap-1.5"
              >
                <span>🔑</span>
                <span>ຕໍ່ອາຍຸ Facebook Token ດຽວນີ້ (ອັບເດດທຸກເຄື່ອງອັດຕະໂນມັດ)</span>
              </button>
            </div>
          )}

          {/* Notification Permission Prompt Banner */}
          {notificationPermission !== 'granted' && (
            <div className="mx-3 my-2 p-2.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-teal-500/15 border border-amber-500/30 dark:border-amber-500/20 flex items-center justify-between gap-2.5 shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg shrink-0">🔔</span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                    ເປີດແຈ້ງເຕືອນໜ້າຈໍ (Popup)
                  </p>
                  <p className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                    ເດັ້ງເທິງໜ້າຈໍມືຖືເໝືອນ WhatsApp / Messenger
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-[10.5px] font-extrabold shrink-0 shadow-xs active:scale-95 cursor-pointer transition-all"
              >
                ເປີດດຽວນີ້
              </button>
            </div>
          )}

          {/* Conversations Scrollable List */}
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800/60 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
          >
            {loading && conversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">ກຳລັງໂຫຼດລາຍການແຊັດ...</div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-3">
                <p className="text-3xl">📭</p>
                <p className="text-xs font-semibold">ບໍ່ພົບລາຍການແຊັດ</p>
                <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                  {filterPlatform === 'whatsapp'
                    ? 'ຍັງບໍ່ມີລາຍການແຊັດ WhatsApp. ກົດປຸ່ມ [ແຊັດໃໝ່] ເພື່ອເລີ່ມຕົ້ນສົນທະນາຜ່ານເບີໂທລະສັບ'
                    : filterPlatform === 'tiktok'
                    ? 'ຍັງບໍ່ມີລາຍການແຊັດ TikTok. ກົດປຸ່ມ [ແຊັດໃໝ່] ເພື່ອບັນທຶກແຊັດກັບລູກຄ້າ TikTok'
                    : 'ເມື່ອລູກຄ້າທັກມາຜ່ານ Facebook Messenger ຫຼື ຊ່ອງທາງອື່ນໆ ຈະຂຶ້ນຢູ່ບ່ອນນີ້ທັນທີ'}
                </p>
                {(filterPlatform === 'whatsapp' || filterPlatform === 'tiktok') && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewChatPlatform(filterPlatform);
                      openNewChatModal();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-bold shadow-xs active:scale-95 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>+ ສ້າງແຊັດ {filterPlatform === 'whatsapp' ? 'WhatsApp' : 'TikTok'} ໃໝ່</span>
                  </button>
                )}
              </div>
            ) : (
              filteredConversations.map((convo) => {
                const isSelected = selectedConvo?.id === convo.id;
                const hasUnread = (convo.unread_count || 0) > 0;
                return (
                  <div
                    key={convo.id}
                    onClick={() => handleOpenConversation(convo)}
                    className={`p-3 cursor-pointer transition-all flex items-start gap-3 relative ${
                      isSelected
                        ? 'bg-teal-500/10 dark:bg-teal-500/15 border-l-4 border-teal-500'
                        : hasUnread
                        ? 'bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50/80 dark:hover:bg-rose-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {/* Avatar with Platform Badge */}
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-teal-500 to-emerald-600 text-white font-bold text-sm flex items-center justify-center shadow-xs">
                        {convo.customer_name?.charAt(0) || 'U'}
                      </div>
                      <div className="absolute -bottom-0.5 -right-0.5 bg-white dark:bg-slate-900 rounded-full p-0.5 shadow-xs border border-slate-100 dark:border-slate-800">
                        {getPlatformIcon(convo.platform, 'w-3.5 h-3.5')}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span
                          className={`text-xs truncate ${
                            hasUnread
                              ? 'font-black text-slate-950 dark:text-white'
                              : 'font-bold text-slate-900 dark:text-white'
                          }`}
                        >
                          {convo.customer_name}
                        </span>
                        <span
                          className={`text-[10px] shrink-0 font-medium ${
                            hasUnread ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-400'
                          }`}
                        >
                          {formatConvoTime(convo.updated_at)}
                        </span>
                      </div>

                      <p
                        className={`text-xs truncate mb-1 ${
                          hasUnread
                            ? 'font-bold text-slate-800 dark:text-slate-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {convo.last_message?.includes('[ວິດີໂອ]') || convo.last_message?.includes('ส่งวิดีโอ')
                          ? '🎥 [ວິດີໂອ]'
                          : convo.last_message?.includes('[ຮູບພາບ]')
                          ? '📷 [ຮູບພາບ]'
                          : convo.last_message || 'ບໍ່ມີຂໍ້ຄວາມ'}
                      </p>

                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400 capitalize">
                          {convo.platform}
                        </span>
                        {hasUnread && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-black flex items-center justify-center shadow-xs">
                            {convo.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ─── RIGHT: CHAT MESSAGES WINDOW ─── */}
        <div
          className={`lg:col-span-8 h-full min-h-0 flex flex-col bg-slate-50/40 dark:bg-slate-950/20 ${
            mobileView === 'list' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedConvo ? (
            <>
              {/* Chat Window Top Bar */}
              <div className="shrink-0 p-2.5 sm:p-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    onClick={handleBackToList}
                    className="lg:hidden p-1.5 -ml-1 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="ກັບຄືນ"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>

                  <div className="relative shrink-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-tr from-teal-500 to-emerald-600 text-white font-bold text-sm flex items-center justify-center shadow-xs">
                      {selectedConvo.customer_name?.charAt(0) || 'U'}
                    </div>
                    <div className="absolute -bottom-0.5 -right-0.5 bg-white dark:bg-slate-900 rounded-full p-0.5 shadow-xs border border-slate-100 dark:border-slate-800">
                      {getPlatformIcon(selectedConvo.platform, 'w-3.5 h-3.5')}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {selectedConvo.customer_name}
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono truncate">
                      ID: {selectedConvo.customer_id}
                    </p>
                  </div>
                </div>

                {/* Top Action Buttons Cluster */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => syncFacebookMessages(false)}
                    disabled={syncingFb}
                    className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-all flex items-center gap-1 active:scale-95 cursor-pointer disabled:opacity-50"
                    title="ກວດສອບຂໍ້ຄວາມໃໝ່ ແລະ ສະຖານະອ່ານແລ້ວທັນທີ"
                  >
                    <svg className={`w-3.5 h-3.5 ${syncingFb ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span className="hidden sm:inline">{syncingFb ? 'ກຳລັງຊິ້ງ...' : 'ຊິ້ງຕອນນີ້'}</span>
                  </button>

                  {selectedConvo.platform === 'whatsapp' && (
                    <a
                      href={`https://wa.me/${selectedConvo.customer_id.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(inputText || `ສະບາຍດີ ${shopName} ຍິນດີຕ້ອນຮັບ`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-[#25D366] hover:bg-[#20ba59] text-white shadow-xs transition-all flex items-center gap-1 active:scale-95"
                      title="ເປີດແຊັດໃນ WhatsApp (wa.me)"
                    >
                      <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                        <path d="M12.031 0C5.396 0 0 5.395 0 12.03c0 2.119.553 4.185 1.603 6.007L.062 24l6.128-1.608A12.007 12.007 0 0012.031 24c6.634 0 12.03-5.395 12.03-12.03S18.665 0 12.031 0zm-.005 21.977a9.92 9.92 0 01-5.06-1.385l-.363-.216-3.76.986.999-3.664-.236-.376A9.914 9.914 0 012.057 12.03c0-5.5 4.475-9.975 9.969-9.975 5.495 0 9.97 4.475 9.97 9.975 0 5.5-4.475 9.975-9.97 9.975z" />
                      </svg>
                      <span className="hidden sm:inline">WhatsApp ↗</span>
                    </a>
                  )}

                  {selectedConvo.platform === 'tiktok' && (
                    <a
                      href={`https://www.tiktok.com/@${selectedConvo.customer_id.replace(/^@/, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-black dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white shadow-xs transition-all flex items-center gap-1 active:scale-95 border border-slate-700"
                      title="ເປີດໂປຣໄຟລ໌ TikTok"
                    >
                      <span className="text-xs">🎵</span>
                      <span className="hidden sm:inline">TikTok ↗</span>
                    </a>
                  )}

                  {selectedConvo.platform === 'facebook' && (
                    <a
                      href={`https://m.me/${activePageId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-[#1877F2] hover:bg-[#166fe5] text-white shadow-xs transition-all flex items-center gap-1 active:scale-95"
                      title="ເປີດ Messenger"
                    >
                      <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                      </svg>
                      <span className="hidden sm:inline">Messenger ↗</span>
                    </a>
                  )}

                  <button
                    onClick={handleCreateOrderForCustomer}
                    className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500 hover:bg-rose-600 text-white shadow-xs transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer"
                    title="ສ້າງອໍເດີໃຫ້ລູກຄ້ານີ້"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                    </svg>
                    <span className="hidden sm:inline">ສ້າງອໍເດີ</span>
                  </button>

                  <button
                    onClick={toggleQuickReplies}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                      showQuickReplies
                        ? 'bg-violet-600 text-white shadow-xs'
                        : 'bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-500/30 hover:bg-violet-100'
                    }`}
                    title="ຂໍ້ຄວາມຕອບດ່ວນ"
                  >
                    <span>⚡</span>
                    <span className="hidden sm:inline">ຕອບດ່ວນ</span>
                  </button>

                  <button
                    onClick={() => handleDeleteConversation(selectedConvo)}
                    className="p-1.5 sm:px-2 sm:py-1.5 rounded-xl text-xs font-bold text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="ລຶບຫ້ອງແຊັດນີ້"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    <span className="hidden sm:inline">ລຶບ</span>
                  </button>
                </div>
              </div>

              {/* Quick Replies Drawer */}
              {showQuickReplies && (
                <div className="shrink-0 p-2.5 sm:p-3 bg-violet-50/90 dark:bg-violet-950/40 border-b border-violet-200/80 dark:border-violet-900/50 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-violet-900 dark:text-violet-200">
                    <span className="flex items-center gap-1">
                      <span>⚡</span> ຂໍ້ຄວາມຕອບດ່ວນ (ກົດເພື່ອວາງຂໍ້ຄວາມ)
                    </span>
                    <button
                      onClick={closeQuickReplies}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                    {quickTemplates.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setInputText(t.content);
                          closeQuickReplies();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-violet-200/60 dark:border-violet-700/60 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-violet-100/60 dark:hover:bg-slate-700 transition-all shrink-0 active:scale-95 text-left max-w-[220px] truncate shadow-2xs cursor-pointer"
                      >
                        <span className="font-bold text-violet-600 dark:text-violet-400 mr-1">
                          {t.title}:
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 truncate">
                          {t.content}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Messages History List */}
              <div
                ref={messagesContainerRef}
                onScroll={handleMessagesScroll}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3 touch-pan-y"
                style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs space-y-1">
                    <p className="text-3xl">💬</p>
                    <p className="font-bold text-slate-600 dark:text-slate-300">ຍັງບໍ່ມີຂໍ້ຄວາມເທື່ອ</p>
                    <p className="text-[11px] text-slate-400">ພິມຂໍ້ຄວາມດ້ານລຸ່ມເພື່ອເລີ່ມຕົ້ນສົນທະນາ</p>
                  </div>
                ) : (
                  (() => {
                    const lastCustomerMsg = [...messages].reverse().find((m) => m.sender_type === 'customer');
                    const lastCustomerTime = lastCustomerMsg ? new Date(lastCustomerMsg.created_at).getTime() : 0;

                    return messages.map((msg) => {
                      const isAgent = msg.sender_type === 'agent';
                      const msgTime = new Date(msg.created_at).getTime();
                      const isSeenByCustomer =
                        isAgent &&
                        ((msg.mid && readMids.has(msg.mid)) ||
                          (lastCustomerTime > 0 && msgTime <= lastCustomerTime));

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col group ${isAgent ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`relative max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs break-words ${
                              isAgent
                                ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white rounded-tr-xs'
                                : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80 rounded-tl-xs'
                            }`}
                          >
                            {renderMessageBubble(msg)}

                            <button
                              onClick={() => handleCopyText(msg.text, msg.id)}
                              title="ຄັດລອກຂໍ້ຄວາມ"
                              className="absolute -top-2 right-1 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-800/80 text-white text-[9px] px-1.5 py-0.5 rounded-md backdrop-blur-sm cursor-pointer"
                            >
                              {copiedId === msg.id ? '✓ ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}
                            </button>
                          </div>
                          <span className="text-[10px] text-slate-400 mt-1 px-1 flex items-center gap-1 font-medium">
                            {isAgent ? (
                              isSeenByCustomer ? (
                                <>
                                  <span className="text-teal-600 dark:text-teal-400 font-semibold">ເຫັນແລ້ວ</span>
                                  <span>•</span>
                                  <span>
                                    {new Date(msg.created_at).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  <span className="text-teal-600 dark:text-teal-400 font-bold">✓✓</span>
                                </>
                              ) : (
                                <>
                                  <span className="text-slate-400 dark:text-slate-500 font-medium">ສົ່ງແລ້ວ</span>
                                  <span>•</span>
                                  <span>
                                    {new Date(msg.created_at).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  <span className="text-slate-400 font-bold">✓</span>
                                </>
                              )
                            ) : (
                              <>
                                <span>{selectedConvo.customer_name}</span>
                                <span>•</span>
                                <span>
                                  {new Date(msg.created_at).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                      );
                    });
                  })()
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Reply Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="shrink-0 p-2 sm:p-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 sm:gap-2 bg-white dark:bg-slate-900"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={toggleQuickReplies}
                  className="p-2 rounded-xl text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors shrink-0 cursor-pointer"
                  title="ຂໍ້ຄວາມຕອບດ່ວນ"
                >
                  <span className="text-base leading-none">⚡</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage}
                  className="p-2 rounded-xl text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                  title="ສົ່ງຮູບພາບ / ສະລິບ"
                >
                  {uploadingImage ? (
                    <svg className="w-5 h-5 animate-spin text-teal-600" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  )}
                </button>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`ຕອບກັບ ${selectedConvo.customer_name}...`}
                  className="flex-1 px-3 sm:px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />

                <button
                  type="submit"
                  disabled={!inputText.trim() || sending || isSendingRef.current}
                  className="px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-xs hover:shadow-md flex items-center gap-1.5 shrink-0 disabled:opacity-40 transition-all cursor-pointer active:scale-95"
                >
                  <span>{sending ? 'ກຳລັງສົ່ງ...' : 'ສົ່ງ'}</span>
                  <svg className="w-3.5 h-3.5 rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-slate-400 p-8 text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shadow-xs">
                💬
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300">
                ເລືອກລູກຄ້າເພື່ອເລີ່ມຕົ້ນສົນທະນາ
              </h4>
              <p className="text-[11px] text-slate-400 max-w-xs">
                ເລືອກຫ້ອງແຊັດຈາກລາຍຊື່ດ້ານຊ້າຍ ເພື່ອເບິ່ງປະຫວັດ ແລະ ພິມຕອບກັບລູກຄ້າ
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ─── MODAL: ຕັ້ງຄ່າ / ຕໍ່ອາຍຸ Facebook Page Access Token ─── */}
      {showFbConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-[#1877F2]/10 text-[#1877F2] flex items-center justify-center text-base">
                  🔑
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    ຕັ້ງຄ່າການເຊື່ອມຕໍ່ Facebook Messenger
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ບັນທຶກຄັ້ງດຽວ ຊິງຄ໌ໃຫ້ທຸກເຄື່ອງ (ມືຖື & ຄອມ) ອັດຕະໂນມັດ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowFbConfigModal(false);
                  setDetectedPages([]);
                }}
                className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Current Status Box */}
              <div
                className={`p-3 rounded-2xl border text-xs space-y-1 ${
                  fbStatus === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                }`}
              >
                <p className="font-extrabold">
                  {fbStatus === 'ok'
                    ? `🟢 ສະຖານະປັດຈຸບັນ: ເຊື່ອມຕໍ່ປົກກະຕິ ${fbConfig.pageName ? `(${fbConfig.pageName})` : ''}`
                    : '🔴 ສະຖານະປັດຈຸບັນ: Token ໝົດອາຍຸ ຫຼື ຖືກຍົກເລີກສິດ'}
                </p>
                {fbErrorDetail && (
                  <p className="text-[11px] font-mono opacity-90 break-words">{fbErrorDetail}</p>
                )}
              </div>

              {/* Quick 3-step instructions + Direct Meta Explorer Link */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-2">
                <p className="font-extrabold text-slate-800 dark:text-slate-100">
                  ວິທີເອົາ Token ໃໝ່ (ໃຊ້ເວລາ 30 ວິນາທີ):
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>ກົດປຸ່ມສີຟ້າຂ້າງລຸ່ມເພື່ອເປີດໜ້າ <b>Meta Graph API Explorer</b></li>
                  <li>
                    ເລືອກ App ຂອງຮ້ານ &rarr; ໃນຊ່ອງ <b>User or Page</b> ເລືອກເພຈຮ້ານ (ພ້ອມສິດ{' '}
                    <code className="px-1 py-0.5 bg-slate-200 dark:bg-slate-700 rounded">pages_messaging</code>,{' '}
                    <code className="px-1 py-0.5 bg-slate-200 dark:bg-slate-700 rounded">pages_manage_metadata</code>) ແລ້ວກົດ{' '}
                    <b>Generate Access Token</b>
                  </li>
                  <li>ຄັດລອກ <b>Access Token</b> (ໃສ່ໄດ້ທັງ User Token ຫຼື Page Token) ມາວາງໃສ່ຊ່ອງລຸ່ມນີ້ແລ້ວກົດບັນທຶກ!</li>
                </ol>
                <a
                  href="https://developers.facebook.com/tools/explorer/?method=GET&path=me%2Faccounts%3Ffields%3Did%2Cname%2Caccess_token&version=v21.0"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white text-[11px] font-bold shadow-xs transition-all"
                >
                  <span>🌐 ເປີດ Meta Graph API Explorer ↗</span>
                </a>
              </div>

              {detectedPages.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    ພົບຫຼາຍເພຈໃນບັນຊີນີ້ — ກະລຸນາເລືອກເພຈທີ່ຕ້ອງການເຊື່ອມຕໍ່:
                  </p>
                  <div className="space-y-2">
                    {detectedPages.map((pg) => (
                      <button
                        key={pg.id}
                        type="button"
                        disabled={verifyingFbToken}
                        onClick={() => handleSelectDetectedPage(pg)}
                        className="w-full p-3 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50/60 dark:bg-teal-950/30 hover:bg-teal-100 dark:hover:bg-teal-900/40 flex items-center justify-between text-left transition-all cursor-pointer"
                      >
                        <div>
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white">{pg.name}</p>
                          <p className="text-[10px] font-mono text-slate-500">Page ID: {pg.id}</p>
                        </div>
                        <span className="text-xs font-bold text-teal-700 dark:text-teal-300">ເລືອກເພຈນີ້ &rarr;</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleVerifyAndSaveFbToken} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Facebook Access Token (Page Token ຫຼື User Token) *
                    </label>
                    <textarea
                      rows={3}
                      required
                      placeholder="ວາງ Token ທີ່ຂຶ້ນຕົ້ນດ້ວຍ EAA..."
                      value={fbTokenInput}
                      onChange={(e) => setFbTokenInput(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ລະຫັດເພຈ (Facebook Page ID)
                    </label>
                    <input
                      type="text"
                      value={fbPageIdInput}
                      onChange={(e) => setFbPageIdInput(e.target.value)}
                      placeholder={DEFAULT_FB_PAGE_ID}
                      className="w-full px-3.5 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                    <p className="mt-1 text-[10px] text-slate-400">
                      ລະບົບຈະກວດຫາ Page ID ແລະ Page Token ໃຫ້ອັດຕະໂນມັດທັນທີທີ່ກົດບັນທຶກ
                    </p>
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFbConfigModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      ຍົກເລີກ
                    </button>
                    <button
                      type="submit"
                      disabled={verifyingFbToken || !fbTokenInput.trim()}
                      className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      {verifyingFbToken ? 'ກຳລັງກວດສອບກັບ Facebook...' : 'ກວດສອບ & ບັນທຶກ Token ✅'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: ສ້າງແຊັດໃໝ່ (New Chat Modal) ─── */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold text-sm">
                  💬
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    ສ້າງແຊັດໃໝ່
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ເລືອກຊ່ອງທາງ ແລະ ໃສ່ຂໍ້ມູນລູກຄ້າເພື່ອເລີ່ມຕົ້ນແຊັດ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeNewChatModal}
                className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNewChat} className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  ຊ່ອງທາງການແຊັດ (Platform)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewChatPlatform('whatsapp')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      newChatPlatform === 'whatsapp'
                        ? 'bg-[#25D366]/10 border-[#25D366] text-[#25D366]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>💬</span>
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewChatPlatform('tiktok')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      newChatPlatform === 'tiktok'
                        ? 'bg-rose-500/10 border-rose-500 text-rose-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>🎵</span>
                    <span>TikTok</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewChatPlatform('facebook')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      newChatPlatform === 'facebook'
                        ? 'bg-blue-500/10 border-blue-500 text-blue-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>📱</span>
                    <span>Facebook</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ຊື່ລູກຄ້າ *
                </label>
                <input
                  type="text"
                  required
                  placeholder="ຕົວຢ່າງ: ສົມພອນ, ນ້ອງດາວ, Customer..."
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {newChatPlatform === 'whatsapp'
                    ? 'ເບີໂທລະສັບ WhatsApp *'
                    : newChatPlatform === 'tiktok'
                    ? 'ຊື່ບັນຊີ TikTok (@username) *'
                    : 'Facebook ID / ລິ້ງໂປຣໄຟລ໌ *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    newChatPlatform === 'whatsapp'
                      ? '020 5555 1234 ຫຼື 20 9xxxxxxx'
                      : newChatPlatform === 'tiktok'
                      ? '@username'
                      : 'facebook_user_id'
                  }
                  value={newCustomerId}
                  onChange={(e) => setNewCustomerId(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 font-mono"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  {newChatPlatform === 'whatsapp'
                    ? 'ລະບົບຈະປັບເປັນຮູບແບບເບີລາວ (+856 20...) ໃຫ້ອັດຕະໂນມັດ'
                    : newChatPlatform === 'tiktok'
                    ? 'ໃສ່ຊື່ບັນຊີ TikTok ຂອງລູກຄ້າເພື່ອໃຫ້ກົດເປີດແຊັດ DM ໄດ້ງ່າຍ'
                    : 'ລະຫັດຜູ້ໃຊ້ ຫຼື ຊື່ຜູ້ໃຊ້ Facebook'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ຂໍ້ຄວາມເລີ່ມຕົ້ນ (ເລືອກໃສ່ ຫຼື ບໍ່ໃສ່ກໍໄດ້)
                </label>
                <textarea
                  rows={2}
                  placeholder="ສະບາຍດີເຈົ້າ! ຍິນດີໃຫ້ບໍລິການ..."
                  value={newInitialMsg}
                  onChange={(e) => setNewInitialMsg(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeNewChatModal}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={creatingChat || !newCustomerName.trim() || !newCustomerId.trim()}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-xs transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  {creatingChat ? 'ກຳລັງສ້າງ...' : 'ເລີ່ມຕົ້ນແຊັດ 🚀'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
