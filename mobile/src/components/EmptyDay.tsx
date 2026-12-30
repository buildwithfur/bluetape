import type { FamilyRoleWithOwner } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useAddWork, useAllWork } from '../api';
import { addDays, shortDate, shortWeekday, todayInSingapore } from '../dates';
import { nextAfter, nextDay, type WorkItem } from '../day';
import { useDayView } from '../dayView';
import { JOB_DRAWINGS } from '../drawings';
import { FIRST_JOBS, jobWork, type JobId } from '../jobs';
import { useReadWork } from '../reading';
import { DrawingButton, DrawingButtons, Empty } from './Empty';
import { FormError, SmallButton } from './form';

/** A day without work: what comes next, or common jobs for a family that has none at all. */
export function EmptyDay({
  day,
  role,
  shows,
  everyone,
  userId,
}: {
  day: string;
  role: FamilyRoleWithOwner;
  /** Whether work belongs to whoever is on show. */
  shows: (item: WorkItem) => boolean;
  everyone: boolean;
  userId: string;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const view = useDayView();
  const work = useAllWork(role);
  const add = useAddWork();
  const today = todayInSingapore();
  const next = nextAfter((work.data ?? []).filter(shows), day);
  const [nextItem] = useReadWork(next ? [next.item] : []);
  const offersJobs = role !== 'user' && everyone && work.data?.length === 0;

  const addJob = (id: JobId) =>
    add.mutate({
      inputs: [jobWork(id, t(`job.${id}`), userId)],
      onSaved: (saved) => {
        const lands = nextDay(saved, today);
        view.land([saved.key], lands === today ? null : lands);
      },
    });

  // A weekday's name is enough within a week.
  const when = (date: string) =>
    (date < addDays(day, 7) ? shortWeekday : shortDate)(date, i18n.language);

  return (
    <Empty
      drawing="today"
      title={t('today.nothingPlanned')}
      detail={
        next && nextItem
          ? t('today.next', { title: nextItem.title, day: when(next.date) })
          : undefined
      }
    >
      {offersJobs ? (
        <DrawingButtons>
          {FIRST_JOBS.map((id) => (
            <DrawingButton
              key={id}
              drawing={JOB_DRAWINGS[id]}
              label={t(`job.short.${id}`)}
              accessibilityLabel={`${t('action.add')}: ${t(`job.${id}`)}`}
              disabled={add.isPending}
              onPress={() => addJob(id)}
            />
          ))}
        </DrawingButtons>
      ) : null}
      <View>
        <SmallButton
          tone="accent"
          label={t('task.add')}
          onPress={() => router.push({ pathname: '/tasks/new', params: { day } })}
        />
      </View>
      <FormError message={add.isError ? t('task.saveFailed') : null} />
    </Empty>
  );
}
