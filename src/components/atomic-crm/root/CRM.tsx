import type {
  CoreAdminProps,
  AuthProvider,
  DashboardComponent,
  LayoutComponent,
} from "ra-core";
import { CustomRoutes, Resource, CanAccess } from "ra-core";
import { localStorageStore } from "ra-core";
import { AccessDeniedPage } from "../layout/AccessDeniedPage";
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Route, Navigate } from "react-router";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { Admin } from "@/components/admin/admin";
import { ForgotPasswordPage } from "@/components/supabase/forgot-password-page";
import { SetPasswordPage } from "@/components/supabase/set-password-page";
import { OAuthConsentPage } from "@/components/supabase/oauth-consent-page";

import companies from "../companies";
import contacts from "../contacts";
import { MobileDashboard } from "../dashboard/MobileDashboard";
import deals from "../deals";
import leads from "../leads";
import projects from "../projects";
const CompanyDrivePage = lazy(() =>
  import("../files/CompanyDrivePage").then((m) => ({
    default: m.CompanyDrivePage,
  })),
);
const PortalsPage = lazy(() =>
  import("../portals/PortalsPage").then((m) => ({ default: m.PortalsPage })),
);
const CalendarPage = lazy(() =>
  import("../calendar/CalendarPage").then((m) => ({
    default: m.CalendarPage,
  })),
);
const PerformancePage = lazy(() =>
  import("../performance/PerformancePage").then((m) => ({
    default: m.PerformancePage,
  })),
);
const MessengerPage = lazy(() =>
  import("../messenger/MessengerPage").then((m) => ({
    default: m.MessengerPage,
  })),
);
const QuotesPage = lazy(() =>
  import("../quotes/QuotesPage").then((m) => ({ default: m.QuotesPage })),
);
const QuotationTermsPage = lazy(
  () => import("../quotes/terms/QuotationTermsPage"),
);
const InvoicesPage = lazy(() =>
  import("../invoices/InvoicesPage").then((m) => ({ default: m.InvoicesPage })),
);
const FeedPage = lazy(() =>
  import("../feed/FeedPage").then((m) => ({ default: m.FeedPage })),
);

const FullScreenBrandLoader = () => <BrandLoader fullScreen />;

const LazyRoute = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
);
import { Layout } from "../layout/Layout";
import { MobileLayout } from "../layout/MobileLayout";
import { TenantProvider } from "@/hooks/useTenant";
import { LoginPage } from "../login/LoginPage";
import { BrandLoader } from "../brand/BrandLoader";
import { SignupPage } from "../login/SignupPage";
import { ConfirmationRequired } from "../login/ConfirmationRequired";

import {
  getAuthProvider as defaultAuthProviderBuilder,
  getDataProvider as defaultDataProviderBuilder,
} from "../providers/supabase";
import { withSessionConfigSync } from "../providers/commons/authSession";
import sales from "../sales";
import {
  CONFIGURATION_STORE_KEY,
  type ConfigurationContextValue,
} from "./ConfigurationContext";
import type { CrmDataProvider } from "../providers/types";
import {
  defaultCompanySectors,
  defaultCurrency,
  defaultDarkModeLogo,
  defaultDealCategories,
  defaultDealPipelineStatuses,
  defaultDealStages,
  defaultLightModeLogo,
  defaultNoteStatuses,
  defaultTaskTypes,
  defaultTitle,
} from "./defaultConfiguration";
import { i18nProvider as defaulti18nProvider } from "../providers/commons/i18nProvider";
import { useIsMobile } from "@/hooks/use-mobile.ts";
import { ContactListMobile } from "../contacts/ContactList.tsx";
import meetings from "../meetings";
import { PageSkeleton } from "../misc/Skeletons";
import { lazyNamed } from "../misc/lazyNamed";
import {
  CHANGELOG_PATH,
  IMPORT_PATH,
  PROFILE_PATH,
  SETTINGS_PATH,
} from "../misc/pagePaths";

// Pages download when first opened (the service worker keeps them for later),
// so starting the app on a phone stays light. The layouts show the skeleton.
const Dashboard = lazyNamed(
  () => import("../dashboard/Dashboard"),
  "Dashboard",
);
const MyDayPage = lazyNamed(() => import("../my-day/MyDayPage"), "MyDayPage");
const ImportPage = lazyNamed(() => import("../misc/ImportPage"), "ImportPage");
const ChangelogPage = lazyNamed(
  () => import("../misc/ChangelogPage"),
  "ChangelogPage",
);
const SettingsPageMobile = lazyNamed(
  () => import("../settings/SettingsPageMobile"),
  "SettingsPageMobile",
);
const ProfilePage = lazyNamed(
  () => import("../settings/ProfilePage"),
  "ProfilePage",
);
const SettingsPage = lazyNamed(
  () => import("../settings/SettingsPage"),
  "SettingsPage",
);
const MobileTasksList = lazyNamed(
  () => import("../tasks/MobileTasksList.tsx"),
  "MobileTasksList",
);
const ContactShow = lazyNamed(
  () => import("../contacts/ContactShow.tsx"),
  "ContactShow",
);
const CompanyShow = lazyNamed(
  () => import("../companies/CompanyShow.tsx"),
  "CompanyShow",
);
const NoteShowPage = lazyNamed(
  () => import("../notes/NoteShowPage.tsx"),
  "NoteShowPage",
);
const UserAccessPage = lazyNamed(
  () => import("../access/UserAccessPage"),
  "UserAccessPage",
);
const RequestAccessPage = lazyNamed(
  () => import("../access/RequestAccessPage"),
  "RequestAccessPage",
);
const GuestWaitingRoomPage = lazy(() =>
  import("../meetings/GuestWaitingRoomPage").then((m) => ({
    default: m.GuestWaitingRoomPage,
  })),
);

const defaultStore = localStorageStore(undefined, "CRM");

export type CRMProps = {
  dataProvider?: CrmDataProvider;
  authProvider?: AuthProvider;
  i18nProvider?: CoreAdminProps["i18nProvider"];
  disableTelemetry?: boolean;
  store?: CoreAdminProps["store"];
  dashboard?: DashboardComponent;
  layout?: LayoutComponent;
} & Partial<ConfigurationContextValue>;

/**
 * CRM Component
 *
 * This component sets up and renders the main CRM application using `ra-core`. It provides
 * default configurations and themes but allows for customization through props. The component
 * seeds the store with any custom prop values for backwards compatibility.
 *
 * @param {LabeledValue[]} companySectors - The list of company sectors used in the application.
 * @param {string} currency - The ISO 4217 currency code used to format monetary values (e.g. "USD", "EUR", "GBP").
 * @param {RaThemeOptions} darkTheme - The theme to use when the application is in dark mode.
 * @param {LabeledValue[]} dealCategories - The categories of deals used in the application.
 * @param {string[]} dealPipelineStatuses - The statuses of deals in the pipeline used in the application.
 * @param {DealStage[]} dealStages - The stages of deals used in the application.
 * @param {RaThemeOptions} lightTheme - The theme to use when the application is in light mode.
 * @param {string} darkModeLogo - Logo shown in dark mode and on the auth pages. Must be an imported asset, an absolute URL, or a data URI — never a route-relative path like "./logos/x.svg", which breaks on nested routes such as /oauth/consent (issue #291).
 * @param {string} lightModeLogo - Logo shown in light mode. Same rule as darkModeLogo: imported asset, absolute URL, or data URI only.
 * @param {NoteStatus[]} noteStatuses - The statuses of notes used in the application.
 * @param {LabeledValue[]} taskTypes - The types of tasks used in the application.
 * @param {string} title - The title of the CRM application.
 *
 * @returns {JSX.Element} The rendered CRM application.
 *
 * @example
 * // Basic usage of the CRM component
 * import { CRM } from '@/components/atomic-crm/dashboard/CRM';
 *
 * const App = () => (
 *     <CRM
 *         darkModeLogo="https://example.com/logo-dark.svg"
 *         lightModeLogo="https://example.com/logo-light.svg"
 *         title="My Custom CRM"
 *         lightTheme={{
 *             ...defaultTheme,
 *             palette: {
 *                 primary: { main: '#0000ff' },
 *             },
 *         }}
 *     />
 * );
 *
 * export default App;
 */
export const CRM = ({
  companySectors = defaultCompanySectors,
  currency = defaultCurrency,
  dealCategories = defaultDealCategories,
  dealPipelineStatuses = defaultDealPipelineStatuses,
  dealStages = defaultDealStages,
  darkModeLogo = defaultDarkModeLogo,
  lightModeLogo = defaultLightModeLogo,
  noteStatuses = defaultNoteStatuses,
  taskTypes = defaultTaskTypes,
  title = defaultTitle,
  dataProvider = defaultDataProviderBuilder(),
  authProvider = defaultAuthProviderBuilder(),
  i18nProvider = defaulti18nProvider,
  store = defaultStore,
  disableTelemetry,
  ...rest
}: CRMProps) => {
  useEffect(() => {
    if (
      disableTelemetry ||
      process.env.NODE_ENV !== "production" ||
      typeof window === "undefined" ||
      typeof window.location === "undefined" ||
      typeof Image === "undefined"
    ) {
      return;
    }
    const img = new Image();
    img.src = `https://atomic-crm-telemetry.marmelab.com/atomic-crm-telemetry?domain=${window.location.hostname}`;
  }, [disableTelemetry]);

  // Seed the store with CRM prop values if not already stored
  // (backwards compatibility for prop-based config)
  useEffect(() => {
    if (!store.getItem(CONFIGURATION_STORE_KEY)) {
      store.setItem(CONFIGURATION_STORE_KEY, {
        companySectors,
        currency,
        dealCategories,
        dealPipelineStatuses,
        dealStages,
        noteStatuses,
        taskTypes,
        title,
        darkModeLogo,
        lightModeLogo,
      } satisfies ConfigurationContextValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  const isMobile = useIsMobile();

  // on login, pre-fetch the configuration to avoid a flickering
  // when accessing the app for the first time
  const wrappedAuthProvider = useMemo<AuthProvider>(
    () => withSessionConfigSync(authProvider, dataProvider, store),
    [authProvider, dataProvider, store],
  );

  const ResponsiveAdmin = isMobile ? MobileAdmin : DesktopAdmin;

  return (
    // TenantProvider makes the company switcher effective: the selected
    // company drives data filters and which tenant's permissions apply.
    <TenantProvider>
      <ResponsiveAdmin
        dataProvider={dataProvider}
        authProvider={wrappedAuthProvider}
        i18nProvider={i18nProvider}
        store={store}
        loginPage={LoginPage}
        requireAuth
        disableTelemetry
        {...rest}
      />
    </TenantProvider>
  );
};

const DesktopAdmin = (
  props: CoreAdminProps & {
    dashboard?: DashboardComponent;
    layout?: LayoutComponent;
  },
) => {
  return (
    <Admin
      layout={props.layout ?? Layout}
      dashboard={props.dashboard ?? Dashboard}
      loading={FullScreenBrandLoader}
      {...props}
    >
      <CustomRoutes noLayout>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sign-up" element={<Navigate to="/login" replace />} />
        <Route
          path={SignupPage.path}
          element={<Navigate to="/login" replace />}
        />
        <Route
          path={ConfirmationRequired.path}
          element={<ConfirmationRequired />}
        />
        <Route path={SetPasswordPage.path} element={<SetPasswordPage />} />
        <Route
          path={ForgotPasswordPage.path}
          element={<ForgotPasswordPage />}
        />
        <Route path={OAuthConsentPage.path} element={<OAuthConsentPage />} />
        <Route
          path="/m/:joinCode"
          element={
            <LazyRoute>
              <GuestWaitingRoomPage />
            </LazyRoute>
          }
        />
      </CustomRoutes>

      <CustomRoutes>
        <Route
          path="/users-access"
          element={
            <CanAccess
              resource="users"
              action="manage"
              accessDenied={<AccessDeniedPage />}
            >
              <UserAccessPage />
            </CanAccess>
          }
        />
        <Route path="/request-access" element={<RequestAccessPage />} />
        <Route
          path="/my-day"
          element={
            <CanAccess
              resource="my-day"
              action="view"
              accessDenied={<AccessDeniedPage />}
            >
              <MyDayPage />
            </CanAccess>
          }
        />
        <Route
          path="/calendar"
          element={
            <CanAccess
              resource="my-day"
              action="view"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <CalendarPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/quotes"
          element={
            <CanAccess
              resource="quotes"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <QuotesPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/quotes/terms"
          element={
            <CanAccess
              resource="quotes"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <QuotationTermsPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/invoices"
          element={
            <CanAccess
              resource="invoices"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <InvoicesPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/feed"
          element={
            <CanAccess
              resource="feed_posts"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <FeedPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/messages"
          element={
            <CanAccess
              resource="messages"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <MessengerPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/portals"
          element={
            <CanAccess
              resource="portals"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <PortalsPage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/files"
          element={
            <CanAccess
              resource="drive"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <CompanyDrivePage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route
          path="/performance"
          element={
            <CanAccess
              resource="performance"
              action="list"
              accessDenied={<AccessDeniedPage />}
            >
              <LazyRoute>
                <PerformancePage />
              </LazyRoute>
            </CanAccess>
          }
        />
        <Route path={PROFILE_PATH} element={<ProfilePage />} />
        <Route
          path={SETTINGS_PATH}
          element={
            <CanAccess
              resource="configuration"
              action="edit"
              accessDenied={<AccessDeniedPage />}
            >
              <SettingsPage />
            </CanAccess>
          }
        />
        <Route
          path={IMPORT_PATH}
          element={
            <CanAccess
              resource="configuration"
              action="edit"
              accessDenied={<AccessDeniedPage />}
            >
              <ImportPage />
            </CanAccess>
          }
        />
        <Route
          path={CHANGELOG_PATH}
          element={
            <CanAccess
              resource="changelog"
              action="view"
              accessDenied={<AccessDeniedPage />}
            >
              <ChangelogPage />
            </CanAccess>
          }
        />
      </CustomRoutes>
      <Resource name="deals" {...deals} />
      <Resource name="projects" {...projects} />
      <Resource name="leads" {...leads} />
      <Resource name="contacts" {...contacts} />
      <Resource name="companies" {...companies} />
      <Resource name="contact_notes" />
      <Resource name="deal_notes" />
      <Resource name="tasks" />
      <Resource name="daily_reports" />
      <Resource name="conversations" />
      <Resource name="messages" />
      <Resource name="quotations" />
      <Resource name="invoices" />
      <Resource name="feed_posts" />
      <Resource name="meetings" {...meetings} />
      <Resource name="sales" {...sales} />
      <Resource name="tags" />
    </Admin>
  );
};

const MobileAdmin = (
  props: CoreAdminProps & {
    dashboard?: DashboardComponent;
    layout?: LayoutComponent;
  },
) => {
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            gcTime: 1000 * 60 * 60 * 24, // 24 hours
            networkMode: "offlineFirst",
          },
          mutations: {
            networkMode: "offlineFirst",
          },
        },
      }),
    [],
  );
  const asyncStoragePersister = useMemo(
    () =>
      createAsyncStoragePersister({
        storage: localStorage,
      }),
    [],
  );

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        dehydrateOptions: {
          // Picks the queries saved to localStorage for offline use: successful
          // ones (react-query's default rule, inlined because the persister
          // types its own copy of query-core), except those flagged with
          // `meta: { persist: false }`, like the global search, which caches one
          // query per typed term.
          shouldDehydrateQuery: (query) =>
            query.state.status === "success" && query.meta?.persist !== false,
        },
      }}
    >
      <Admin
        queryClient={queryClient}
        layout={props.layout ?? MobileLayout}
        dashboard={props.dashboard ?? MobileDashboard}
        loading={FullScreenBrandLoader}
        {...props}
      >
        <CustomRoutes noLayout>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/sign-up" element={<Navigate to="/login" replace />} />
          <Route
            path={SignupPage.path}
            element={<Navigate to="/login" replace />}
          />
          <Route
            path={ConfirmationRequired.path}
            element={<ConfirmationRequired />}
          />
          <Route path={SetPasswordPage.path} element={<SetPasswordPage />} />
          <Route
            path={ForgotPasswordPage.path}
            element={<ForgotPasswordPage />}
          />
          <Route path={OAuthConsentPage.path} element={<OAuthConsentPage />} />
          <Route
            path="/m/:joinCode"
            element={
              <LazyRoute>
                <GuestWaitingRoomPage />
              </LazyRoute>
            }
          />
        </CustomRoutes>
        <CustomRoutes>
          <Route
            path="/users-access"
            element={
              <CanAccess
                resource="users"
                action="manage"
                accessDenied={<AccessDeniedPage />}
              >
                <UserAccessPage />
              </CanAccess>
            }
          />
          <Route path="/request-access" element={<RequestAccessPage />} />
          <Route path={PROFILE_PATH} element={<ProfilePage />} />
          <Route path="/my-day" element={<MyDayPage />} />
          <Route
            path="/calendar"
            element={
              <CanAccess
                resource="my-day"
                action="view"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <CalendarPage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/quotes"
            element={
              <CanAccess
                resource="quotes"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <QuotesPage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/quotes/terms"
            element={
              <CanAccess
                resource="quotes"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <QuotationTermsPage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/invoices"
            element={
              <CanAccess
                resource="invoices"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <InvoicesPage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/feed"
            element={
              <LazyRoute>
                <FeedPage />
              </LazyRoute>
            }
          />
          <Route
            path="/messages"
            element={
              <LazyRoute>
                <MessengerPage />
              </LazyRoute>
            }
          />
          <Route
            path="/portals"
            element={
              <CanAccess
                resource="portals"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <PortalsPage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/files"
            element={
              <CanAccess
                resource="drive"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <CompanyDrivePage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path="/performance"
            element={
              <CanAccess
                resource="performance"
                action="list"
                accessDenied={<AccessDeniedPage />}
              >
                <LazyRoute>
                  <PerformancePage />
                </LazyRoute>
              </CanAccess>
            }
          />
          <Route
            path={SETTINGS_PATH}
            element={
              <CanAccess
                resource="configuration"
                action="edit"
                accessDenied={<AccessDeniedPage />}
              >
                <SettingsPageMobile />
              </CanAccess>
            }
          />
          <Route path={CHANGELOG_PATH} element={<ChangelogPage />} />
        </CustomRoutes>
        <Resource name="deals" {...deals} />
        <Resource name="projects" {...projects} />
        <Resource name="leads" {...leads} />
        <Resource
          name="contacts"
          list={ContactListMobile}
          show={ContactShow}
          recordRepresentation={contacts.recordRepresentation}
        >
          <Route path=":id/notes/:noteId" element={<NoteShowPage />} />
        </Resource>
        <Resource name="companies" list={companies.list} show={CompanyShow} />
        <Resource name="contact_notes" />
        <Resource name="deal_notes" />
        <Resource name="tasks" list={MobileTasksList} />
        <Resource name="daily_reports" />
        <Resource name="conversations" />
        <Resource name="messages" />
        <Resource name="quotations" />
        <Resource name="invoices" />
        <Resource name="feed_posts" />
        <Resource name="meetings" {...meetings} />
        <Resource name="sales" {...sales} />
        <Resource name="tags" />
      </Admin>
    </PersistQueryClientProvider>
  );
};
