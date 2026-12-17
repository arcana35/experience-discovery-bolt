import type { Experience } from '@/types/analysis';

/**
 * 経験削除の「元に戻す」用の純粋ロジック。
 *
 * 復元では経験オブジェクトをそのまま元の位置へ戻す。updatedAt を
 * 進めてしまうと、分析済みの経験まで「分析後に編集された」扱いに
 * なり、未反映件数（countStaleExperiences）が削除前とずれてしまう。
 * そのまま戻せば、分析済み・未分析・編集済みのどの状態でも
 * 未反映件数は削除前の値へ戻る。
 */
export interface DeletedExperience {
  experience: Experience;
  /** 削除前の配列での位置。復元時にここへ差し戻す。 */
  index: number;
}

/** 経験を1件取り除き、復元に必要な情報と一緒に返す。無ければ null。 */
export function removeExperience(
  experiences: Experience[],
  id: string,
): { next: Experience[]; deleted: DeletedExperience } | null {
  const index = experiences.findIndex((experience) => experience.id === id);
  if (index === -1) return null;
  return {
    next: experiences.filter((experience) => experience.id !== id),
    deleted: { experience: experiences[index], index },
  };
}

/**
 * 削除した経験を元の位置へ戻す。
 * 待っている間に同じIDの経験が戻っていたら（サンプル再投入など）
 * 二重登録を避けて null を返す。位置は現在の長さに合わせて丸める
 * （間に他の経験が減っていても末尾へ戻せるように）。
 */
export function restoreDeletedExperience(
  experiences: Experience[],
  deleted: DeletedExperience,
): Experience[] | null {
  if (experiences.some((experience) => experience.id === deleted.experience.id)) {
    return null;
  }
  const index = Math.min(Math.max(deleted.index, 0), experiences.length);
  return [
    ...experiences.slice(0, index),
    deleted.experience,
    ...experiences.slice(index),
  ];
}
