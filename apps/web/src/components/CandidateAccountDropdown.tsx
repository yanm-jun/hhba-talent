import {useEffect,useId,useRef,useState} from 'react';
import {Bookmark,BriefcaseBusiness,ChevronDown,ChevronRight,ClipboardList,FileUser,LayoutDashboard,Scale,Search,Settings,UserRound} from 'lucide-react';
import {Link} from '../router';
import {getHHBAPaymentHistory,getHHBAPaymentState,type HHBAPaymentState,type HHBAPaymentHistory} from '../services/opcpay';
import '../styles/candidate-account-dropdown.css';

// The personal center is a navigation disclosure, not a separate candidate account system.
// Quick links expose active services; account settings opens the existing profile workspace.
export const CANDIDATE_ACCOUNT_LINKS=[
 {label:'工作台',path:'/candidate/account',Icon:LayoutDashboard},
 {label:'智能岗位匹配',path:'/candidate/match',Icon:Search},
 {label:'我的简历',path:'/candidate/account/resume',Icon:FileUser},
 {label:'我的收藏',path:'/candidate/saved',Icon:Bookmark},
 {label:'历史查找',path:'/candidate/account/applications',Icon:ClipboardList},
 {label:'职业成长档案',path:'/candidate/account/career',Icon:BriefcaseBusiness},
 {label:'劳动权益知识',path:'/candidate/account/legal-aid',Icon:Scale},
 {label:'账户设置',path:'/candidate/account/profile',Icon:Settings}
] as const;

export function CandidateAccountDropdown({displayName}:{displayName?:string}){
 const [open,setOpen]=useState(false);
 const [payment,setPayment]=useState<HHBAPaymentState|null>(null);
 const [orders,setOrders]=useState<HHBAPaymentHistory['orders']>([]);
 const lastPaymentCheck=useRef(0);
 const [paymentLoading,setPaymentLoading]=useState(false);
 const [paymentRefresh,setPaymentRefresh]=useState(0);
 const root=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 // Snapshot state before a touch/pointer focuses the trigger; focusing can open the menu.
 const pointerWasOpen=useRef(false);
 const id=useId();
 useEffect(()=>{
  if(!open||(paymentRefresh===0&&Date.now()-lastPaymentCheck.current<30000))return;
  let cancelled=false;
  const timer=window.setTimeout(()=>{
   lastPaymentCheck.current=Date.now();
   setPaymentLoading(true);
   getHHBAPaymentState().then(async state=>{
    if(cancelled)return;
    setPayment(state);
    if(state.enabled){
     try{const history=await getHHBAPaymentHistory();if(!cancelled)setOrders(history.orders||[]);}
     catch{/* A history failure does not hide existing quota. */}
    }
   }).catch(()=>{}).finally(()=>{if(!cancelled)setPaymentLoading(false);});
  },250);
  return()=>{cancelled=true;window.clearTimeout(timer);};
 },[open,paymentRefresh]);
 useEffect(()=>{
  if(!open)return;
  function outside(event:PointerEvent){
   if(event.target instanceof Node && !root.current?.contains(event.target))setOpen(false);
  }
  function escape(event:KeyboardEvent){
   if(event.key==='Escape'){
    setOpen(false);
    if(root.current?.contains(document.activeElement))trigger.current?.focus();
   }
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return ()=>{
   document.removeEventListener('pointerdown',outside);
   document.removeEventListener('keydown',escape);
  };
 },[open]);
 return <div ref={root} className="hhba-account-dropdown"
  onPointerEnter={event=>{if(event.pointerType==='mouse')setOpen(true);}}
  onPointerLeave={event=>{if(event.pointerType==='mouse')setOpen(false);}}
  onPointerDownCapture={event=>{if(event.target===trigger.current)pointerWasOpen.current=open;}}
  onFocusCapture={()=>setOpen(true)}
  onBlurCapture={event=>{
   const next=event.relatedTarget;
   if(!(next instanceof Node)||!event.currentTarget.contains(next))setOpen(false);
  }}>
  <button ref={trigger} type="button" className="auth hhba-account-dropdown-trigger"
   aria-label={(displayName||'个人中心')+'账户导航'} aria-expanded={open} aria-controls={id}
   onClick={event=>setOpen(event.detail>0?!pointerWasOpen.current:true)}>
   <UserRound size={15} aria-hidden="true"/><span>{displayName||'个人中心'}</span><ChevronDown size={13} aria-hidden="true"/>
  </button>
  {open&&<div id={id} role="navigation" className="hhba-account-dropdown-panel" aria-label="个人中心快速导航">
    <div className="hhba-account-dropdown-links">
     {CANDIDATE_ACCOUNT_LINKS.map(({label,path,Icon})=><Link
       to={path} key={path} className="hhba-account-dropdown-item"
       onClick={()=>setOpen(false)}>
       <Icon size={16} strokeWidth={1.8} aria-hidden="true"/>
       <span className="hhba-account-dropdown-copy">
        <strong>{label}</strong>
       </span>
       <ChevronRight size={15} aria-hidden="true" className="hhba-account-dropdown-chevron"/>
      </Link>)}
    </div>
    {payment?.enabled&&<section className="hhba-account-payment" aria-label="我的求职权益">
      <div className="hhba-account-payment-heading">
        <strong>我的求职权益</strong>
        <button type="button" disabled={paymentLoading} onClick={()=>setPaymentRefresh(n=>n+1)}>刷新</button>
      </div>
      <div className="hhba-account-payment-values">
        <div><small>深度匹配</small><b>{payment.access?.remaining??0}<em>次</em></b></div>
        <div><small>简历优化</small><b>{payment.resume_edits_remaining??0}<em>次</em></b></div>
      </div>
      {orders.length>0&&<div className="hhba-account-payment-orders">
       <strong>最近购买记录</strong>
       {orders.slice(0,3).map(order=><div key={order.action_id}>
        <span>¥19.90 · {order.created_at?.slice(0,10)}</span>
        <small>{order.status==='PAID'?'已付款':order.status==='REFUNDED'?'已退款':
          order.status==='READY'?'等待付款':order.status==='FAILED'?'订单失败':'待确认'}</small>
       </div>)}
      </div>}
      {orders.length>0&&<p className="hhba-account-payment-status-note">订单展示最近一次查询状态，付款权益以服务端核验为准。</p>}
      <Link to="/candidate/match" className="hhba-account-payment-link" onClick={()=>setOpen(false)}>查看匹配与权益</Link>
    </section>}
   </div>}
 </div>;
}
