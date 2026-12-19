import { useUser } from '@clerk/clerk-react'
import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AdminTripView } from './components/AdminView'
import { OrganizerTerms } from './components/OrganizerTerms'
import { SiteFooter } from './components/SiteFooter'
import { api } from './lib/api'
import { RequireSignIn, useIsAdmin } from './lib/auth'
import { useLimitedPreview } from './lib/preview'
import { AdminPage } from './pages/AdminPage'
import { AdminEmailProblemsPage } from './pages/AdminEmailProblemsPage'
import { AdminForwardedReceiptsPage } from './pages/AdminForwardedReceiptsPage'
import { AdminEmailPage, AdminEmailsPage } from './pages/AdminEmailsPage'
import { AdminRequestsPage } from './pages/AdminRequestsPage'
import { AdminSentEmailsPage } from './pages/AdminSentEmailsPage'
import { AdminMembershipsPage } from './pages/AdminMembershipsPage'
import { AdminMetricsPage } from './pages/AdminMetricsPage'
import { AdminSettingsPage } from './pages/AdminSettingsPage'
import { AdminTripsPage } from './pages/AdminTripsPage'
import { ContactPage } from './pages/ContactPage'
import { ControlPanelPage } from './pages/ControlPanelPage'
import { EditTripPage } from './pages/EditTripPage'
import { FaqPage } from './pages/FaqPage'
import { GiftPage } from './pages/GiftPage'
import { GuestTripPage } from './pages/GuestTripPage'
import { HomePage } from './pages/HomePage'
import { JoinPage } from './pages/JoinPage'
import { LimitedPreviewPage } from './pages/LimitedPreviewPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { FeaturesPage } from './pages/FeaturesPage'
import { PricingPage } from './pages/PricingPage'
import { ItinerariesPage } from './pages/ItinerariesPage'
import { YourPeoplePage } from './pages/YourPeoplePage'
import { PaidFeaturesPage } from './pages/PaidFeaturesPage'
import { PeoplePage } from './pages/PeoplePage'
import { PrivacyPage } from './pages/PrivacyPage'
import { RoomPlannerPage } from './pages/RoomPlannerPage'
import { SignInPage } from './pages/SignInPage'
import { StopInvitesPage } from './pages/StopInvitesPage'
import { StopUpdatesPage } from './pages/StopUpdatesPage'
import { TermsPage } from './pages/TermsPage'
import { TripsPage } from './pages/TripsPage'

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/organize"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <TripsPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/stop/:token" element={<StopUpdatesPage />} />
        <Route path="/stop-invites/:token" element={<StopInvitesPage />} />
        <Route path="/gift/:token" element={<GiftPage />} />
        <Route path="/t/:slug" element={<GuestTripPage />} />
        <Route
          path="/t/:slug/join"
          element={
            <RequireSignIn>
              <JoinPage />
            </RequireSignIn>
          }
        />
        <Route path="/organize/new" element={<NewTrip />} />
        <Route
          path="/organize/:id"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <EditTripPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/:id/control"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <ControlPanelPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/:id/planner"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <RoomPlannerPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/:id/people"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <PeoplePage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireSignIn>
              <AdminPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/trips"
          element={
            <RequireSignIn>
              <AdminTripsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/trips/:id/control"
          element={
            <RequireSignIn>
              <AdminTripView page="control">
                <ControlPanelPage />
              </AdminTripView>
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/trips/:id/edit"
          element={
            <RequireSignIn>
              <AdminTripView page="edit">
                <EditTripPage />
              </AdminTripView>
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/trips/:id/planner"
          element={
            <RequireSignIn>
              <AdminTripView page="planner">
                <RoomPlannerPage />
              </AdminTripView>
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/trips/:id/people"
          element={
            <RequireSignIn>
              <PeoplePage admin />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/requests"
          element={
            <RequireSignIn>
              <AdminRequestsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/emails"
          element={
            <RequireSignIn>
              <AdminEmailsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/emails/:kind"
          element={
            <RequireSignIn>
              <AdminEmailPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/email-problems"
          element={
            <RequireSignIn>
              <AdminEmailProblemsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/sent-emails"
          element={
            <RequireSignIn>
              <AdminSentEmailsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/forwarded-receipts"
          element={
            <RequireSignIn>
              <AdminForwardedReceiptsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/metrics"
          element={
            <RequireSignIn>
              <AdminMetricsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/memberships"
          element={
            <RequireSignIn>
              <AdminMembershipsPage />
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/people"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <YourPeoplePage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/itineraries"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <ItinerariesPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/organize/features"
          element={
            <RequireSignIn>
              <OrganizerTerms>
                <PaidFeaturesPage />
              </OrganizerTerms>
            </RequireSignIn>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <RequireSignIn>
              <AdminSettingsPage />
            </RequireSignIn>
          }
        />
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignInPage mode="sign-up" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {/* One footer under every page, signed in or not (privacy, terms, release notes, contact). */}
      <div className="pt-12">
        <SiteFooter />
      </div>
    </>
  )
}

/**
 * A limited preview (a switch in System Settings): only admins, and people the admin approved for early access
 * (issue #39), start trips. Everyone else, signed in or not, gets the early access page, which needs no sign-in and no
 * Organizer Terms. With the preview off, anyone signs in and starts one.
 */
function NewTrip() {
  const { isLoaded, isSignedIn } = useUser()
  const preview = useLimitedPreview()
  // An admin, or anyone once the preview is off, needs no early access.
  const anyone = useIsAdmin() || preview === false
  const [approved, setApproved] = useState<boolean | null>(null)
  useEffect(() => {
    if (!isSignedIn || anyone) return
    api
      .canStartTrips()
      .then((r) => setApproved(r.allowed))
      .catch(() => setApproved(false))
  }, [isSignedIn, anyone])
  if (!isLoaded || preview === null) return null
  if (!anyone && isSignedIn && approved === null) return null
  if (!anyone && !approved) return <LimitedPreviewPage />
  return (
    <RequireSignIn>
      <OrganizerTerms>
        <EditTripPage />
      </OrganizerTerms>
    </RequireSignIn>
  )
}
