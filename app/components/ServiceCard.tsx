'use client';

import React, { type ReactNode } from 'react';
import { ServiceIcon, type ServiceIconName } from './ServiceIcon';
import styles from './Home.module.css';

export type ServiceTone = 'amber' | 'emerald' | 'red' | 'indigo' | 'violet' | 'cyan';

export function ServiceGrid({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3 className={styles.heading}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none">
          <circle cx="12" cy="10" r="8" fill="var(--sun)" />
          <path d="M1 15H9M15 15H23M4 18H20M9 21H16" stroke="var(--ink)" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        {title}
      </h3>
      <div className={styles.grid}>{children}</div>
    </>
  );
}

interface ServiceCardProps {
  label: string;
  icon: ServiceIconName;
  tone: ServiceTone;
  badge?: number;
  onClick: () => void;
  warningBadge?: boolean;
  warningTitle?: string;
  comingSoon?: boolean;
}

export const ServiceCard = React.memo(function ServiceCard({
  label, icon, tone, badge = 0, onClick, comingSoon, warningBadge, warningTitle,
}: ServiceCardProps) {
  return (
    <button type="button" className={styles.card} data-tone={tone} onClick={onClick}>
      <span className={styles.art}>
        <ServiceIcon name={icon} />
      </span>
      <span className={styles.label}>{label}</span>
      {comingSoon ? (
        <span className={styles.soon}>ໄວໆນີ້</span>
      ) : badge > 0 ? (
        <span className={styles.badge}>
          <span aria-hidden="true">{badge > 99 ? '99+' : badge}</span>
          <span className="sr-only">{badge}</span>
        </span>
      ) : warningBadge ? (
        <span className={styles.badge} title={warningTitle}>
          <span aria-hidden="true">!</span>
          <span className="sr-only">{warningTitle}</span>
        </span>
      ) : null}
    </button>
  );
});
