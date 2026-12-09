import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useGameStage } from './GameProjection';
import { TeamWheelDraw } from './TeamWheelDraw';
import { isLead, teamFor, type Snapshot } from './model';
import { Field, Form, Panel, TeamName } from './ui';

type Competition = {groups:number[][]; winners:(number|null)[]; champion:number|null};
type Ballot = {revision:number; rounds:Competition[]};
export function JengaGroups({data}:{data:Snapshot}) {
  const client=useQueryClient();
  const key=['jenga-groups',data.event.id];
  const [draw,setDraw]=useState<number[]>([]);
  const editable=isLead(data.role)||data.role==='judge';
  const query=useQuery({
    queryKey:key,refetchInterval:5000,
    queryFn:async () => {
      const result=await supabase.rpc('event_ops_fixture_ballot',{event_key:data.event.id,game_key:'jenga'});
      if(result.error) throw result.error;
      return result.data as Ballot;
    },
  });
  const change=useMutation({
    mutationFn:async ({operation,...payload}:{operation:string;[name:string]:unknown}) => {
      const result=await supabase.rpc('event_ops_change_jenga_groups',{
        event_key:data.event.id,operation,payload:{...payload,revision:query.data?.revision},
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
    heading:champion ? 'Jenga champion' : finalists.length===2 ? 'Jenga final' : 'Jenga tower groups',
    team:champion?.name,
    lines:finalists.length===2 ? [finalists.map(name).join(' vs ')] :
      groups.map((group,index)=>`Tower ${index+1} · ${group.map(name).join(', ')}`),
  } : undefined);

  return <Panel title="Jenga tower groups" fullscreen>
    <p>Five teams play on Tower 1 and five play on Tower 2. Each tower’s winning team advances to the final.</p>
    <p>Final scores · Winner 10 points · Runner-up 5 points · Other participating teams 2 points each.</p>
    {query.isPending ? <p role="status">Loading groups…</p> : query.isError ?
      <button onClick={()=>void query.refetch()}>Retry loading groups</button> :
      groups ? <>
        <div className="ecc-field-grid">{groups.map((group,index)=><section key={index}>
          <h3>Tower {index+1}</h3>
          <ul>{group.map(number=><li key={number}><TeamName team={teamFor(data.teams,number)} /></li>)}</ul>
          {competition.winners[index]!==null && <p>Group winner · {name(competition.winners[index]!)}</p>}
          {editable && !champion && <Form label="Save group winner" onSave={async values=>{
            try {await change.mutateAsync({operation:'group_winner',group:index,team:Number(values.team)});return true;}
            catch {return false;}
          }}><Field label={`Tower ${index+1} winner`}><select name="team" required defaultValue={competition.winners[index]??''}>
            <option value="" disabled>Select winner</option>
            {group.map(number=><option key={number} value={number}>{name(number)}</option>)}
          </select></Field></Form>}
        </section>)}</div>
        {finalists.length===2 && <section><h3>Final · {finalists.map(name).join(' vs ')}</h3>
          {champion ? <p>Champion · {champion.name}. Placement and participation points have been saved.</p> : editable && <Form label="Save winner and award points" onSave={async values=>{
            try {await change.mutateAsync({operation:'final_winner',team:Number(values.team)});return true;}
            catch {return false;}
          }}><Field label="Final winner"><select name="team" required defaultValue="">
            <option value="" disabled>Select winner</option>{finalists.map(number=><option key={number} value={number}>{name(number)}</option>)}
          </select></Field></Form>}
        </section>}
      </> : query.data?.rounds.length ? <p>Use Game options to reset the previous Jenga matchups before drawing two tower groups.</p> :
      data.teams.length!==10 ? <p>Add exactly ten teams to draw two groups of five.</p> :
      editable ? draw.length<10 ? <TeamWheelDraw teams={data.teams}
        eligible={data.teams.filter(team=>!draw.includes(team.number)).map(team=>team.number)}
        disabled={change.isPending} title={`Tower ${draw.length<5 ? 1:2} · Draw team ${draw.length%5+1} of 5`}
        label="Spin for next team" onDraw={number=>setDraw(previous=>[...previous,number])} /> :
        <><p>Tower 1 · {draw.slice(0,5).map(name).join(', ')}</p><p>Tower 2 · {draw.slice(5).map(name).join(', ')}</p>
        <button disabled={change.isPending} onClick={()=>change.mutate({operation:'draw',teams:draw})}>Save tower groups</button></> :
        <p>The event lead will draw the tower groups.</p>}
    {change.isError && <p role="alert">{change.error.message}</p>}
  </Panel>;
}
