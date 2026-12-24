import { useState } from 'react';
import { fitnessExercises } from './fitnessExercises';
import { FitnessHeats } from './FitnessHeats';
import type { Snapshot } from './model';

export function FitnessWorkspace({ data }: { data: Snapshot }) {
  const [station, setStation] = useState<(typeof fitnessExercises)[number]>(fitnessExercises[0]);
  return <>
    <div className="ecc-actions" role="group" aria-label="Fitness exercise">
      {fitnessExercises.map(exercise => <button key={exercise.id} type="button" aria-pressed={exercise.id === station.id}
        onClick={() => setStation(exercise)}>{exercise.name}</button>)}
    </div>
    <FitnessHeats key={station.id} data={data} station={station} />
  </>;
}
