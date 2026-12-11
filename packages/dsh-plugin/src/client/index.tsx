import type { Context } from '@deepseek-ai/cordis';
import type { ReactNode } from 'react';
import { KNOWFIT_PLUGIN_ID, KNOWFIT_SIDEBAR_KIND } from '../shared/protocol.js';
import { createKnowfitClientApi, type KnowfitClientApi } from './api.js';
import { BundleSettingsCard, type BundleSettingsCardProps } from './BundleSettingsCard.js';
import { SidebarDashboard, type SidebarDashboardProps } from './SidebarDashboard.js';
import {
  KnowfitAssessSessionCard,
  KnowfitGetStatsCard,
  KnowfitLogWorkoutCard,
  type KnowfitToolCardProps,
} from './ToolCards.js';

interface DshSlotsServiceLike {
  inject(name: string, callback: () => (() => void) | Generator<() => void, void, void>): () => void;
  register(
    options: {
      name: string;
      key?: string;
      id?: string;
      order?: number;
      inject?: (...args: unknown[]) => Record<string, unknown>;
    },
    component: (props: never) => ReactNode,
  ): () => void;
}

interface DshSidebarRightTabsServiceLike {
  register(definition: {
    id: string;
    kind: string;
    priority?: 'extension' | 'builtin' | 'fallback';
    multiple?: boolean;
    keepMounted?: boolean;
    title: () => string;
    guide?: {
      id: string;
      order: number;
      title: () => string;
      description?: () => string;
    }[];
  }): () => void;
}

type ClientContextLike = Context & {
  slots: DshSlotsServiceLike;
  sidebarRightTabs?: DshSidebarRightTabsServiceLike;
};

export const name = 'knowfit-client';
export const inject = ['slots'];

function SidebarTabTitle() {
  return <span className="kf-tab-title">Know-Fit 训练面板</span>;
}

function SidebarDashboardEntry(props: { api: KnowfitClientApi }) {
  return <SidebarDashboard api={props.api} />;
}

function BundleSettingsEntry(props: { api: KnowfitClientApi; view?: 'summary' | 'page' }) {
  return <BundleSettingsCard api={props.api} view={props.view ?? 'page'} />;
}

export function apply(ctx: Context): void {
  const clientCtx = ctx as ClientContextLike;
  const api = createKnowfitClientApi();

  ctx.inject(['sidebarRightTabs'], (scoped) => {
    const sidebarCtx = scoped as ClientContextLike;
    if (!sidebarCtx.sidebarRightTabs) return;
    scoped.effect(
      () =>
        sidebarCtx.sidebarRightTabs!.register({
          id: KNOWFIT_PLUGIN_ID,
          kind: KNOWFIT_SIDEBAR_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => 'Know-Fit 训练面板',
          guide: [
            {
              id: 'knowfit-dashboard',
              order: 45,
              title: () => 'Know-Fit 训练面板',
              description: () => '20 区肌肉热力图、有效组统计、体重曲线与月历明细',
            },
          ],
        }),
      'knowfit:sidebar-tab-definition',
    );
  });

  ctx.effect(
    () =>
      clientCtx.slots.inject('sidebar.right.pane.tab', () =>
        clientCtx.slots.register(
          {
            name: 'sidebar.right.pane.tab',
            key: KNOWFIT_PLUGIN_ID,
            inject: () => ({ api }),
          },
          SidebarDashboardEntry as (props: never) => ReactNode,
        ),
      ),
    'knowfit:sidebar-tab-body',
  );

  ctx.effect(
    () =>
      clientCtx.slots.inject('sidebar.right.pane.tab.title', () =>
        clientCtx.slots.register(
          {
            name: 'sidebar.right.pane.tab.title',
            key: KNOWFIT_PLUGIN_ID,
          },
          SidebarTabTitle as (props: never) => ReactNode,
        ),
      ),
    'knowfit:sidebar-tab-title',
  );

  ctx.effect(
    () =>
      clientCtx.slots.inject('tool.call.toolview', function* () {
        yield clientCtx.slots.register(
          { name: 'tool.call.toolview', key: 'knowfit_log_workout' },
          KnowfitLogWorkoutCard as (props: never) => ReactNode,
        );
        yield clientCtx.slots.register(
          { name: 'tool.call.toolview', key: 'knowfit_get_stats' },
          KnowfitGetStatsCard as (props: never) => ReactNode,
        );
        yield clientCtx.slots.register(
          { name: 'tool.call.toolview', key: 'knowfit_assess_session' },
          KnowfitAssessSessionCard as (props: never) => ReactNode,
        );
      }),
    'knowfit:tool-views',
  );

  ctx.effect(
    () =>
      clientCtx.slots.inject('plugins.bundle.config', () =>
        clientCtx.slots.register(
          {
            name: 'plugins.bundle.config',
            key: KNOWFIT_PLUGIN_ID,
            inject: () => ({ api }),
          },
          BundleSettingsEntry as (props: never) => ReactNode,
        ),
      ),
    'knowfit:bundle-config',
  );
}

export type { BundleSettingsCardProps, KnowfitClientApi, KnowfitToolCardProps, SidebarDashboardProps };
