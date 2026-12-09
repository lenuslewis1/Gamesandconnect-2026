import { useState } from 'react';
import { FitnessNominees } from './FixtureBallot';
import { fitnessExercises } from './fitnessExercises';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useGameStage } from './GameProjection';
import { TeamWheelDraw } from './TeamWheelDraw';
import { isLead, teamFor, type Snapshot } from './model';
import { Field, Form, Panel, TeamName } from './ui';

type Competition = {groups:number[][]; winners:(number|null)[]; champion:number|null};
type Ballot = {revision:number; rounds:Competition[]; nominees?:Record<number,string>};
export function FitnessHeats({data,station}:{data:Snapshot;station:typeof fitnessExercises[number]}) {
  const client=useQueryClient();
  const key=['fitness-heats',data.event.id,station.id];
  const [draw,setDraw]=useState<number[]>([]);
  const editable=isLead(data.role)||data.role==='judge';
  const query=useQuery({
    queryKey:key,refetchInterval:5000,
    queryFn:async () => {
      const result=await supabase.rpc('event_ops_fitness_ballot',{event_key:data.event.id,station_key:station.id});
      if(result.error) throw result.error;
      return result.data as Ballot;
    },
  });
  const change=useMutation({
    mutationFn:async ({operation,...payload}:{operation:string;[name:string]:unknown}) => {
      const result=await supabase.rpc(operation === 'set_nominee' ? 'event_ops_change_fitness_ballot' : 'event_ops_change_fitness_heats',{
        event_key:data.event.id,station_key:station.id,operation,payload:{...payload,revision:query.data?.revision},
      });
      if(result.error) throw result.error;
      return result.data as Ballot;
    },
    onSuccess:next=>{
      client.setQueryData(key,next);
      setDraw([]);
      void client.invalidateQueries({queryKey:['event-control',data.event.id]});
    },
    onError:()=>{void query.refetch();},
  });
  const competition=query.data?.rounds[0];
  const groups=competition?.groups;
  const finalists=competition?.winners?.filter((team):team is number=>team!==null)??[];
  const champion=teamFor(data.teams,competition?.champion??null);
  const name=(number:number)=>teamFor(data.teams,number)?.name??'Team';
  useGameStage('fixtures',groups ? {
    heading:station.name + ' · ' + (champion ? 'Champion' : finalists.length===2 ? 'Final' : 'Five-team heats'),
    detail:station.cue,
    team:champion?.name,
    lines:finalists.length===2 ? [finalists.map(name).join(' vs ')] :
      groups.map((group,index)=>`Heat ${index+1} · ${group.map(name).join(', ')}`),
  } : {heading:station.name+' · Five-team heats',detail:station.cue});

  return <Panel title={station.name + ' heats'} fullscreen>
    <p>Five nominees compete together in each heat. The last participant remaining from each heat advances to the final.</p>
    <p>{station.cue}</p>
    {!groups && !query.data?.rounds.length && isLead(data.role) && <FitnessNominees data={data}
      ballot={{revision:query.data?.revision??0,rounds:[],nominees:query.data?.nominees}} disabled={change.isPending}
      onSave={async (team,person)=>{try {await change.mutateAsync({operation:'set_nominee',team,person});return true;}catch{return false;}}} />}
    {query.isPending ? <p role="status">Loading groups…</p> : query.isError ?
      <button onClick={()=>void query.refetch()}>Retry loading groups</button> :
      groups ? <>
        <div className="ecc-field-grid">{groups.map((group,index)=><section key={index}>
          <h3>Heat {index+1}</h3>
          <ul>{group.map(number=><li key={number}><TeamName team={teamFor(data.teams,number)} /></li>)}</ul>
          {competition.winners[index]!==null && <p>Heat winner · {name(competition.winners[index]!)}</p>}
          {editable && !champion && <Form label="Save heat winner" onSave={async values=>{
            try {await change.mutateAsync({operation:'group_winner',group:index,team:Number(values.team)});return true;}
            catch {return false;}
          }}><Field label={`Heat ${index+1} winner`}><select name="team" required defaultValue={competition.winners[index]??''}>
            <option value="" disabled>Select winner</option>
            {group.map(number=><option key={number} value={number}>{name(number)}</option>)}
          </select></Field></Form>}
        </section>)}</div>
        {finalists.length===2 && <section><h3>Final · {finalists.map(name).join(' vs ')}</h3>
          {champion ? <p>Champion · {champion.name}.</p> : editable && <Form label="Crown final winner" onSave={async values=>{
            try {await change.mutateAsync({operation:'final_winner',team:Number(values.team)});return true;}
            catch {return false;}
          }}><Field label="Final winner"><select name="team" required defaultValue="">
            <option value="" disabled>Select winner</option>{finalists.map(number=><option key={number} value={number}>{name(number)}</option>)}
          </select></Field></Form>}
        </section>}
      </> : query.data?.rounds.length ? <p>Use Game options to reset the previous Fitness matchups before drawing two heat groups.</p> :
      data.teams.length!==10 ? <p>Add exactly ten teams to draw two groups of five.</p> :
      editable ? draw.length<10 ? <TeamWheelDraw teams={data.teams}
        eligible={data.teams.filter(team=>!draw.includes(team.number)).map(team=>team.number)}
        disabled={change.isPending} title={`${station.name} · Heat ${draw.length<5 ? 1:2} · Draw team ${draw.length%5+1} of 5`} spinningTitle={station.name+' · Drawing a team'}
        label="Spin for next team" onDraw={number=>setDraw(previous=>[...previous,number])} /> :
        <><p>Heat 1 · {draw.slice(0,5).map(name).join(', ')}</p><p>Heat 2 · {draw.slice(5).map(name).join(', ')}</p>
        <button disabled={change.isPending} onClick={()=>change.mutate({operation:'draw',teams:draw})}>Save heat groups</button></> :
        <p>The event lead will draw the heat groups.</p>}
    {change.isError && <p role="alert">{change.error.message}</p>}
  </Panel>;
}
