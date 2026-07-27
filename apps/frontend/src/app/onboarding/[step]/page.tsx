'use client';

import { useSyncExternalStore } from 'react';
import { useRouter, useParams, notFound } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { config } from '@/config';

import { TypeSelectionStep } from '@/components/onboarding/steps/TypeSelectionStep';
import { RoleCompanyStep } from '@/components/onboarding/steps/RoleCompanyStep';
import { CareerGoalStep } from '@/components/onboarding/steps/CareerGoalStep';
import { SkillsIndustryStep } from '@/components/onboarding/steps/SkillsIndustryStep';
import { LearningPrefsStep } from '@/components/onboarding/steps/LearningPrefsStep';
import { AccomplishmentsStep } from '@/components/onboarding/steps/AccomplishmentsStep';
import { ExpertiseStep } from '@/components/onboarding/steps/ExpertiseStep';
import { ServiceOfferingsStep } from '@/components/onboarding/steps/ServiceOfferingsStep';
import { AvailabilityStep } from '@/components/onboarding/steps/AvailabilityStep';
import { ExperienceLinkedInStep } from '@/components/onboarding/steps/ExperienceLinkedInStep';
import { BioStep } from '@/components/onboarding/steps/BioStep';
import { SummaryStep } from '@/components/onboarding/steps/SummaryStep';
import type { RiserStepData, LifterStepData, ServiceOfferingInput, OnboardingPath } from '@lyftrr/types';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { authedFetch } from '@/lib/authed-fetch';

function draftStep(step: number): 1 | 2 | 3 {
  if (step <= 3) return 1;
  if (step <= 6) return 2;
  return 3;
}

const EMPTY_STATE = { step: 1, path: undefined as OnboardingPath | undefined, riserData: {} as Record<string, unknown>, lifterData: {} as Record<string, unknown>, consentGiven: false };
const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE_FN = () => EMPTY_STATE;

export default function OnboardingStepPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const params = useParams();
  const stepParam = Number(params?.step);

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  if (!store || !userId) return null;
  if (isNaN(stepParam) || stepParam < 1) return notFound();

  const { path, riserData, lifterData } = state;

  function advanceTo(nextStep: number) {
    store!.getState().advanceStep();
    router.push(`/onboarding/${nextStep}`);
  }

  function goBack(prevStep: number) {
    store!.getState().retreatStep();
    if (prevStep < 1) {
      router.push('/onboarding');
    } else {
      router.push(`/onboarding/${prevStep}`);
    }
  }

  // Step 1: Type selection + inline consent — shared for all paths
  if (stepParam === 1) {
    return (
      <TypeSelectionStep
        userId={userId}
        onComplete={(data) => {
          store.setPath(data.path);
          store.setConsentGiven(true);
          advanceTo(2);
        }}
      />
    );
  }

  // Steps 2+ require a known path
  if (!path) {
    router.push('/onboarding/1');
    return null;
  }

  const isRiserPath = path === 'riser' || path === 'both_riser_phase';
  const isLifterPath = path === 'lifter' || path === 'both_lifter_phase';

  // Riser flow: steps 2–6
  if (isRiserPath) {
    switch (stepParam) {
      case 2:
        return (
          <RoleCompanyStep
            defaultValues={riserData}
            onComplete={(data) => {
              store.updateRiserData(data as Partial<RiserStepData>);
              if (userId) saveDraft(userId, 'riser', draftStep(stepParam), { ...store.getState().riserData, _resumeStep: `/onboarding/3` }).catch(() => {});
              advanceTo(3);
            }}
            onBack={() => goBack(1)}
          />
        );
      case 3:
        return (
          <CareerGoalStep
            defaultValues={riserData}
            onComplete={(data) => {
              store.updateRiserData(data as Partial<RiserStepData>);
              if (userId) saveDraft(userId, 'riser', draftStep(stepParam), { ...store.getState().riserData, _resumeStep: `/onboarding/4` }).catch(() => {});
              advanceTo(4);
            }}
            onBack={() => goBack(2)}
          />
        );
      case 4:
        return (
          <SkillsIndustryStep
            defaultValues={riserData}
            onComplete={(data) => {
              store.updateRiserData(data as Partial<RiserStepData>);
              if (userId) saveDraft(userId, 'riser', draftStep(stepParam), { ...store.getState().riserData, _resumeStep: `/onboarding/5` }).catch(() => {});
              advanceTo(5);
            }}
            onBack={() => goBack(3)}
          />
        );
      case 5:
        return (
          <LearningPrefsStep
            defaultValues={riserData}
            onComplete={(data) => {
              store.updateRiserData(data as Partial<RiserStepData>);
              if (userId) saveDraft(userId, 'riser', draftStep(stepParam), { ...store.getState().riserData, _resumeStep: `/onboarding/6` }).catch(() => {});
              advanceTo(6);
            }}
            onBack={() => goBack(4)}
          />
        );
      case 6:
        return (
          <SummaryStep
            path={path}
            riserData={riserData}
            lifterData={lifterData}
            onBack={() => goBack(5)}
            onConfirm={async () => {
              const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path, userId, ...riserData }),
              });
              if (!res.ok) throw new Error('Submission failed');
              store.clearStorage();
              if (path === 'both_riser_phase') {
                store.getState().transitionToBothLifterPhase();
                router.push('/onboarding/2');
              } else {
                router.push('/your-trajectory-matches');
              }
            }}
          />
        );
    }
  }

  // Lifter flow: steps 2–9
  if (isLifterPath) {
    switch (stepParam) {
      case 2:
        return (
          <RoleCompanyStep
            defaultValues={lifterData as Partial<RiserStepData>}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/3` }).catch(() => {});
              advanceTo(3);
            }}
            onBack={() => goBack(1)}
          />
        );
      case 3:
        return (
          <AccomplishmentsStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/4` }).catch(() => {});
              advanceTo(4);
            }}
            onBack={() => goBack(2)}
          />
        );
      case 4:
        return (
          <ExpertiseStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/5` }).catch(() => {});
              advanceTo(5);
            }}
            onBack={() => goBack(3)}
          />
        );
      case 5:
        return (
          <ServiceOfferingsStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData({ ...(data as Partial<LifterStepData>), service_offerings: (data as { service_offerings: ServiceOfferingInput[] }).service_offerings });
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/6` }).catch(() => {});
              advanceTo(6);
            }}
            onBack={() => goBack(4)}
          />
        );
      case 6:
        return (
          <AvailabilityStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/7` }).catch(() => {});
              advanceTo(7);
            }}
            onBack={() => goBack(5)}
          />
        );
      case 7:
        return (
          <ExperienceLinkedInStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/8` }).catch(() => {});
              advanceTo(8);
            }}
            onBack={() => goBack(6)}
          />
        );
      case 8:
        return (
          <BioStep
            defaultValues={lifterData}
            onComplete={(data) => {
              store.updateLifterData(data as Partial<LifterStepData>);
              if (userId) saveDraft(userId, 'lifter', draftStep(stepParam), { ...store.getState().lifterData, _resumeStep: `/onboarding/9` }).catch(() => {});
              advanceTo(9);
            }}
            onBack={() => goBack(7)}
          />
        );
      case 9:
        return (
          <SummaryStep
            path={path}
            riserData={riserData}
            lifterData={lifterData}
            onBack={() => goBack(8)}
            onConfirm={async () => {
              const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path, userId, ...lifterData }),
              });
              if (!res.ok) throw new Error('Submission failed');
              store.clearStorage();
              router.push('/onboarding/verification-pending');
            }}
          />
        );
    }
  }

  return notFound();
}
