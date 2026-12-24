import {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight, Gamepad2, Search, X, type LucideIcon} from 'lucide-react';
import {controlPath, gameView, type Snapshot} from './model';

type Destination = {key:string;name:string;icon:LucideIcon};

export function JumpMenu({data,allowed}:{data:Snapshot;allowed:Destination[]}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [term,setTerm] = useState('');
  const [index,setIndex] = useState(0);
  const targets = [
    ...allowed,
    ...(allowed.some(item=>item.key==='games') ? data.games.map(g=>({key:gameView(g.id),name:g.name,icon:Gamepad2})) : []),
  ].filter(item=>(item.name+' '+item.key).toLowerCase().includes(term.trim().toLowerCase()));
  function open() {
    setTerm('');
    setIndex(0);
    dialog.current?.showModal();
    dialog.current?.querySelector('[role=listbox]')?.scrollTo(0,0);
    input.current?.focus();
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k' && !document.querySelector('dialog[open]') && !document.fullscreenElement) {
        e.preventDefault();
        open();
      }
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[]);
  useEffect(()=>{dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});},[term,index]);
  return <>
    <button type="button" className="ec-jump" onClick={open} aria-label="Search tools and games"><Search size={16}/><span>Jump to…</span><kbd>Ctrl K</kbd></button>
    <dialog className="ec-command" ref={dialog} aria-label="Jump to a tool or game" onClick={e=>{if(e.target===dialog.current)dialog.current?.close();}}>
      <div><header><Search size={19}/><input ref={input} type="search" aria-label="Search tools and games" placeholder="Search tools and games" value={term}
        onChange={e=>{setTerm(e.target.value);setIndex(0);}} onKeyDown={e=>{
          if(!targets.length) return;
          if(e.key==='Enter') dialog.current?.querySelector<HTMLAnchorElement>('[aria-selected=true]')?.click();
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){
            e.preventDefault();
            setIndex((index+(e.key==='ArrowDown'?1:-1)+targets.length)%targets.length);
          }
        }}/><button aria-label="Close search" onClick={()=>dialog.current?.close()}><X size={17}/></button></header>
        <div role="listbox" aria-label="Destinations">{targets.map(({name,key,icon:Icon},i)=>
          <Link key={key} role="option" aria-selected={i===index} onClick={()=>dialog.current?.close()} to={controlPath+'/'+data.event.id+'/'+key}>
            <Icon size={17}/>{name}<ArrowUpRight size={16}/>
          </Link>)}
          {!targets.length && <p className="ecc-empty">No tools or games match your search.</p>}
        </div>
      </div>
    </dialog>
  </>;
}
