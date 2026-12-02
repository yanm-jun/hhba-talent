import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, BriefcaseBusiness,
  Check, CheckCircle2, ChevronDown, Clock3, Coins, Handshake,
  HeartHandshake, Info, ShieldPlus, Sparkles, UsersRound
} from 'lucide-react';
import { Shell } from '../components/Shell';
import { Link } from '../router';
import type { User } from '../services/api';

const values = [
  { icon: BriefcaseBusiness, title: '连接更广阔的机会', description: '让人才看到更丰富的职业机会，不让能力被信息差埋没。' },
  { icon: HeartHandshake, title: '认真对待劳动者', description: '认真保护求职者的简历和劳动权益，重视有证据的招聘信息。' },
  { icon: Sparkles, title: '让技术真正有用', description: '使用 AI 与产品设计，降低求职者研究岗位与优化简历的成本。' },
  { icon: Handshake, title: '与建设者分享成长', description: '努力让长期参与建设的人获得尊重、成长和合理回报。' },
];

const benefits = [
  { icon: Coins, title: '核心合伙人，共同持股', description: '对于决定长期一起创业、共同承担关键责任的核心伙伴，我们愿意在未来公司依法设立后，按双方约定落实实际股权，而不只是口头上的“干股”。' },
  { icon: Handshake, title: '专项贡献，也值得分享', description: '算法、网申插件、招聘数据、新媒体和商务等专项建设，可以结合目标、贡献和实际项目成果，商议相应的收益分享方式。' },
  { icon: UsersRound, title: '一起参与重要决定', description: '不只是执行任务。愿意负责关键方向的伙伴，也可以一起参与产品路线、技术取舍、增长策略与团队建设。' },
  { icon: Clock3, title: '找到适合彼此的节奏', description: '远程、兼职和长期共建都可以交流。先了解彼此的时间与目标，找到能够持续推进事情的合作方式。' },
  { icon: Sparkles, title: '把想法做成真正的产品', description: '我们已经开始建设 HHBA，也希望和伙伴一起改善用户体验、解决难题，让共同创造的成果被真正看到。' },
  { icon: ShieldPlus, title: '让真诚变成明确的约定', description: '重要的股权、收益、责任与退出安排，会在合作共识形成后依法写清楚，让付出与回报都有依据。' },
];

const roles = [
  {
    id:'tech-lead', team:'技术架构', priority:'P0 · 核心共建', title:'技术负责人 / 全栈架构工程师',
    desc:"统筹 HHBA 国内版与国际版的系统架构、并发能力与安全性。",
    mission:"让 C 端 AI 求职导航、岗位资产、付费权益与后台服务建立在可维护、可恢复的架构上。",
    responsibilities:["统筹 React/TypeScript、Cloudflare Workers/Pages、D1/R2 和 AI 服务的工程架构。","设计国内外业务隔离、安全权限、CI/CD、监控、备份与发布回滚。","解决并发、长任务恢复与成本瓶颈，不通过降低 AI 研究能力规避故障。"],
    required:[
      '有独立交付并维护完整 Web 产品的实践经历；熟悉 React、TypeScript，以及 Node.js 或 Python 后端。',
      '掌握 PostgreSQL、REST API、鉴权与会话安全、日志监控、备份恢复和常见 Web 安全问题。',
      '能够拆解复杂业务、作出技术取舍，并用代码评审、测试与文档推动实际交付。',
      '不以学历或学校作为硬性门槛，能通过项目成果证明能力。'
    ],
    preferred:['有从 MVP 到正式上线的技术负责人经历。','了解低成本云架构、国内网站部署与个人信息保护要求。'],
    challenge:"讲述一次线上性能或稳定性事故：如何定位、恢复、回滚和验证？",
    cooperation:'希望找到真正负责技术方向的长期伙伴。我们愿意围绕未来公司实际股权、技术责任和共同目标展开认真沟通。',
    priorityNote:'首批重点接触；希望优先找到能把整个技术底盘负责起来的人。'
  },
  {
    id:'backend', team:"后端与云计算", priority:"P0 · 核心共建", title:"后端与云计算工程师",
    desc:"解决 Cloudflare 并发承载、异步任务、数据可靠性和权限安全。",
    mission:"保障用户并发研究时，账号、简历、报告历史与订单权益仍然一致、可靠且可恢复。",
    responsibilities:["优化 Workers/Pages、D1/R2 的资源使用、容量规划与可观测性。","设计任务排队、执行锁隔离、幂等重试、状态持久化与心跳恢复。","维护登录、简历、报告、订单权益及管理接口的权限、事务与安全。","建立监控告警、压力测试、备份和回滚流程。"],
    required:["熟悉 TypeScript/Node.js 或 Python 服务端开发、SQL 和数据库事务。","理解异步任务、鉴权、幂等、限流和并发控制。","能展示真实生产排障与性能优化成果。"],
    preferred:["熟悉 Cloudflare D1、Workers、R2、Queues 或 Durable Objects。"],
    challenge:"高并发下研究任务资源接近上限时，如何保护已完成报告并继续未完成任务？",
    cooperation:'可以先合作解决后端关键问题；愿意长期承担技术责任的伙伴，也欢迎进一步讨论核心共建和股权机会。',
    priorityNote:"付费升级 Cloudflare 也需要合理资源隔离和容量规划。"
  },
  {
    id:'ai-data', team:"官方岗位与数据资产", priority:"P0 · 核心共建", title:"招聘数据与 AI 检索工程师",
    desc:"建设可核验、可复用、可去重与失效管理的官方 JD 资产。",
    mission:"将真实企业招聘官网和官方岗位资料沉淀为高质量资产，让中国与海外市场数据严格隔离。",
    responsibilities:["维护企业招聘官网和官方 ATS 入口，核验岗位、链接和 JD 证据。","建立数据资产复用、增量检索、版本、去重与失效管理。","严格隔离中国与海外岗位资产，避免跨市场的数据混用。","标注 AI 参考 JD 的待核验状态，不将其冒充官方职位。"],
    required:["熟悉 Python/TypeScript、SQL、检索、信息抽取与数据清洗。","理解来源追溯、实体去重、数据质量和版本生命周期。"],
    preferred:["了解官方 ATS、跨语言检索或向量召回。"],
    challenge:"相似职位跨市场出现时，如何判断同岗位更新还是完全不同的招聘需求？",
    cooperation:'一起完善行业馆和招聘入口数据，以清晰的成果目标推进合作，讨论适合双方的长期回报。',
    priorityNote:"最终投递仅引导企业官方渠道，不使用第三方招聘聚合平台。"
  },
  {
    id:"ai-agent", team:"AI Agent 与工作流", priority:"P0 · 核心共建", title:"AI Agent 与智能工作流工程师",
    desc:"负责 AI 搜索、JD 核验、评分、报告生成和任务中断恢复。",
    mission:"让简历理解、机会发现、JD 核验、评分与报告交付实时推进、逐份完成且可靠恢复。",
    responsibilities:["完善 OpenAI 模型和工具调用集成，保留可替换性与自主研究能力。","优化搜索、JD 核验、评分和报告任务的独立调度、执行锁与断点续跑。","实现进度实时同步、完整报告逐份交付、证据追溯与质量评估。","建立研究耗时、Token 成本、失败恢复率和心跳监测。"],
    required:["有 LLM Agent、工具调用、RAG 或长任务工作流开发经验。","熟悉 Python/TypeScript、异步任务和结构化结果校验。","能够通过真实样本及自动化测试验证结果。"],
    preferred:["熟悉 OpenAI API、状态持久化和工作流可观测性。"],
    challenge:"第二轮模型响应中断后，怎样从已保存成果恢复，避免丢掉之前的报告？",
    cooperation:'我们很愿意与长期负责匹配算法的伙伴共同创业，围绕算法成果、职责分工和未来实际股权认真协商。',
    priorityNote:"不能以缩减 AI 搜索轮次或人为降低能力替代工程优化。"
  },
  {
    "id": "international-localization",
    "team": "国际市场与本地化",
    "priority": "P1 · 专项共建",
    "title": "国际业务与本地化负责人",
    "desc": "推进英文版与海外官方岗位研究。",
    "mission": "支持 hhba.com.cn 英文版内容、国际业务标准及海外官方招聘信息的研究。",
    "responsibilities": [
      "统一 HHBA 品牌并优化英文用户体验。",
      "研究海外官网和官方 ATS 岗位规则，隔离中外岗位资产。",
      "核对目标市场的隐私、招聘及支付合规边界。"
    ],
    "required": [
      "英语沟通与研究能力，了解至少一个海外招聘市场。",
      "擅长官方来源核验与本地化表达。"
    ],
    "preferred": [
      "有相关真实产品交付或协作经验。"
    ],
    "challenge": "如何建立一个不依赖第三方招聘平台的海外官方职位数据源？",
    "cooperation": "可以先从具体专项开始合作，相关权益和成果由双方书面协商。",
    "priorityNote": "国际版仍在建设，不宣称服务已全面上线。"
  },
  {
    "id": "resume-doc",
    "team": "简历与文档工程",
    "priority": "P1 · 专项共建",
    "title": "AI 简历解析与文档工程师",
    "desc": "保障真实 Word 优化与 PDF 格式保真。",
    "mission": "改进长简历解析、按 JD 的独立版本优化及专业排版导出。",
    "responsibilities": [
      "提升 DOCX/PDF 解析、长文档识别与复杂段落处理。",
      "保留原 Word 格式并保存各个 JD 的独立优化版本。",
      "完善 LibreOffice PDF 转换、差异验证及回归测试。"
    ],
    "required": [
      "熟悉 Python/TypeScript 和 DOCX/OOXML 或 PDF 工程。",
      "有真实文档生成和格式一致性测试经验。"
    ],
    "preferred": [
      "有相关真实产品交付或协作经验。"
    ],
    "challenge": "修改带表格和页眉的 Word 简历时，如何保持版式与原件？",
    "cooperation": "可以先从具体专项开始合作，相关权益和成果由双方书面协商。",
    "priorityNote": "不能虚构简历经历，也不能把模拟提分当成真实复评。"
  },
  {
    "id": "payments",
    "team": "支付与商业化",
    "priority": "P1 · 专项共建",
    "title": "支付与商业化工程师",
    "desc": "保障支付、订单、用户权益和对账可靠。",
    "mission": "打通服务端可信回调、订单状态、权益发放与交易安全。",
    "responsibilities": [
      "设计支付签名验证、回调幂等与订单事务。",
      "保证权益只在服务端确认有效付款后正确处理。",
      "完善退款状态、对账、密钥保护与异常监测。"
    ],
    "required": [
      "熟悉后端 API、Webhook、事务一致性与安全。",
      "有支付或订单系统开发经验。"
    ],
    "preferred": [
      "有相关真实产品交付或协作经验。"
    ],
    "challenge": "支付页面跳回但尚未确认到账，如何避免重复扣费或错误发放权益？",
    "cooperation": "可以先从具体专项开始合作，相关权益和成果由双方书面协商。",
    "priorityNote": "不得将 API 密钥暴露给前端或错误宣传支付结果。"
  },
  {
    id:'edge-apply', team:'网申自动化', priority:"P2 · 人才储备", title:"浏览器网申自动化工程师（储备）",
    desc:"为未来的官网投递辅助工具储备专业人才。",
    mission:"探索经用户授权、提交前可审查的官网表单辅助填写。",
    responsibilities:["研究官网动态表单识别、字段映射与异常处理。","确保最终投递由用户确认，不绕过网站限制。","评估插件权限、隐私与兼容性。"],
    required:['有浏览器扩展或自动化工具开发经历。','熟悉 JavaScript/TypeScript、DOM、扩展权限与隐私保护。'],
    preferred:['有 Playwright、网申表单或 Edge 插件上架经验。'],
    challenge:'说明复杂动态表单如何做到可控自动填写而不擅自替用户提交。',
    cooperation:'从 Edge 网申插件的可用成果开始，欢迎讨论专项收益分享；长期主导产品线的伙伴也可以进一步谈合伙合作。',
    priorityNote:"非当前核心招聘方向，不将尚未上线能力描述为已完成。"
  },
  {
    id:'governance', team:"劳动权益与合规", priority:"P2 · 顾问储备", title:"劳动权益与合规顾问（储备）",
    desc:"关注求职信息真实性、简历隐私、商业化与国际业务合规。",
    mission:"协助制定真实信息、用户数据与跨境业务的合规边界。",
    responsibilities:["研究求职信息、个人信息保护、消费者权益及跨境数据规则。","审视用户告知、申请资料保存、服务说明与争议处理。","提供合作与组织治理的制度意见。"],
    required:[
      '具备劳动关系、法学、人力资源、合规、审计或平台治理相关知识与分析能力。',
      '能够独立梳理事实、识别证据缺口，并撰写明确且可操作的规则文档。',
      '具有保密意识、隐私保护意识和处理利益冲突的判断能力。',
      '认同基于事实的公正评价，而非简单站在任何一方。'
    ],
    preferred:['参与过劳动争议调解、人力资源合规、员工调查或平台申诉流程。','了解个人信息保护、网络招聘及数据治理的监管要求。'],
    challenge:'面对一份员工投诉和企业不同解释，你会如何补充证据、保护反馈者并给双方公平申诉机会？',
    cooperation:'欢迎从制度设计和专业交流开始合作，让未来的企业治理机制建立在可靠事实与公平规则上。',
    priorityNote:"作为顾问储备；正式法律服务须由具备资质的专业人士提供。"
  },
  {
    id:'content-growth', team:'品牌传播与增长', priority:'P0 · 核心共建', title:"新媒体与用户增长负责人",
    desc:"通过真实内容和增长实验提高 HHBA 的获客、留存与付费转化。",
    mission:"建立可信内容渠道，验证成功报告交付、用户复访、转化与真实口碑。",
    responsibilities:["开展面向求职者的公众号、短视频与内容增长实验。","展示真实岗位研究与简历优化价值，不夸大用户录用结果。","衡量注册、报告交付、留存、投诉与付费转化。"],
    required:['可独立完成文案、剪辑或账号运营之一，并展示真实作品。','理解内容版权、真实数据与平台规则。'],
    preferred:['熟悉求职内容、校园社群、抖音、小红书或公众号。'],
    challenge:"制定四周增长实验，说明如何分辨真实用户增长与虚假流量。",
    cooperation:'从真实内容和用户增长出发。愿意长期承担增长责任的伙伴，我们也愿意讨论未来公司实际股权。',
    priorityNote:'优先找到能持续运营一个账号的人，不要求所有平台同时日更。'
  },
  {
    id:'product', team:"前端与交互体验", priority:"P1 · 专项共建", title:"前端与交互体验工程师",
    desc:"改进国内版与英文版的真实研究流程、视觉一致性和移动体验。",
    mission:"让职业画像、实时机会探索、单卡报告与简历优化连贯易用。",
    responsibilities:["维护 React/TypeScript、响应式布局和可访问性。","优化实时状态、报告逐份展示、历史恢复与异常交互。","沿用现有 HHBA Logo 和品牌设计，完成英文版适配。"],
    required:[
      '能够独立完成信息架构、交互方案、原型设计和视觉规范。',
      '熟悉 Figma 或同类设计工具，理解移动端、响应式及无障碍设计。',
      '能把复杂规则解释成用户读得懂、操作得明白的页面。',
      '有可展示的产品案例、作品或前端实现经历。'
    ],
    preferred:['熟悉 React、TypeScript、CSS，能够与开发高效协同。','曾做过招聘、企业 SaaS、社区或后台产品体验优化。'],
    challenge:"设计 21 份报告的逐份交付界面，如何展示真实进度而不制造假数据？",
    cooperation:'希望和重视用户体验的伙伴一起打磨产品，可以从具体页面或用户流程开始合作。',
    priorityNote:'优先优化真实业务闭环，而不是只追求展示动效。'
  },
  {
    id:'other', team:'开放自荐', priority:'开放合作', title:'其他专业 / 自荐加入',
    desc:'不限于以上方向。如果你能解决 HHBA 的关键问题，欢迎告诉我们。',
    mission:'发现尚未被岗位清单覆盖的能力与长期合作可能。',
    responsibilities:['说明你看到的 HHBA 真实问题、改善思路以及能够承担的具体成果。','在初步沟通后再确定适合的专业方向和合作范围。'],
    required:['能够清楚介绍自己擅长什么、做过什么，以及希望解决的问题。','尊重事实、劳动者权益、信息安全和双方的时间。'],
    preferred:['能够提供作品、项目经验、研究案例或可验证的合作经历。'],
    challenge:'用一个真实项目或明确方案，解释你能帮助 HHBA 在未来三个月完成什么。',
    cooperation:'不必拘泥于现有方向。只要你愿意把擅长的事情做出成果，我们也愿意认真讨论合伙或专项合作机会。',
    priorityNote:'开放接收早期专业交流和自荐意向。'
  }
] as const;

const roleGroups = [
  { id: 'core', title: '优先招募 · P0 核心共建', description: '技术负责人、AI Agent、后端云计算、官方招聘数据和用户增长。', ids: ['tech-lead', 'ai-agent', 'backend', 'ai-data', 'content-growth'] },
  { id: 'specialist', title: '重点专项 · P1 合作方向', description: '前端体验、英文版、简历文档与支付商业化。', ids: ['product', 'international-localization', 'resume-doc', 'payments'] },
  { id: 'reserve', title: '未来方向 · P2 人才储备', description: '暂不重点推进，但欢迎相关专业人才交流。', ids: ['edge-apply', 'governance'] },
  { id: 'open', title: '开放自荐', description: '欢迎用真实作品与可执行方案介绍自己。', ids: ['other'] },
] as const;

type Direction = typeof roles[number]['id'];
type FormData = {
  name: string; contact: string; direction: Direction | '';
  experience: string; portfolio: string; strength: string;
  weeklyTime: string; mode: string; note: string; acknowledged: boolean;
};
const blank: FormData = {
  name: '', contact: '', direction: '',
  experience: '', portfolio: '', strength: '',
  weeklyTime: '', mode: '', note: '', acknowledged: false,
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESUME_MAX_BYTES = 10 * 1024 * 1024;
const RESUME_EXTS = ['pdf', 'doc', 'docx'];
function resumeExt(name: string) {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function JumpButton({ onClick, secondary = false, children }: {
  onClick: () => void; secondary?: boolean; children: React.ReactNode
}) {
  return <button type="button" className={secondary ? 'join-btn join-btn-light' : 'join-btn join-btn-primary'} onClick={onClick}>
    {children}<ArrowUpRight size={16} aria-hidden="true" />
  </button>;
}


function BrandManifesto() {
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const elements = Array.from(section.querySelectorAll<HTMLElement>('[data-manifesto-reveal]'));
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.06 });
    elements.forEach((element) => observer.observe(element));
    section.classList.add('join-manifesto-animate');
    return () => {
      observer.disconnect();
      section.classList.remove('join-manifesto-animate');
    };
  }, []);

  return <section ref={sectionRef} className="join-manifesto-section" id="join-manifesto" aria-labelledby="join-manifesto-title">
    <div className="join-manifesto-inner">
      <header className="join-manifesto-intro" data-manifesto-reveal>
        <p className="join-manifesto-eyebrow">汇方职场 · A NOTE FROM HHBA'S FOUNDER</p>
        <h2 id="join-manifesto-title">让劳动更有尊严，让商业更有温度</h2>
      </header>
      <article className="join-manifesto-copy" aria-label="HHBA 品牌宣言全文">
        <p data-manifesto-reveal><strong>每一份简历背后，都是一个认真生活的人。</strong> 有人为了面试奔赴陌生的城市，有人一次次修改简历、等待回应，也有人只是希望通过自己的努力，换来一份稳定的收入和应有的尊重。</p>
        <p data-manifesto-reveal>但现实并不总是如此。虚假的招聘信息、不透明的薪酬待遇、迟迟没有回应的申请，让许多人的期待变成了失望。</p>
        <p data-manifesto-reveal>我们始终相信：<strong>求职者可以不被录用，但不应该被欺骗；员工可以承担责任，但不应该失去尊严；企业可以追求利润，但不应该忽视创造价值的人。</strong> 这正是我们创立 HHBA 的初心。</p>
        <p data-manifesto-reveal>我们不希望劳动者与企业彼此对立。我们相信，员工的幸福与企业的发展，从来不应该是一道单选题。我们希望通过技术与可信的信息，让招聘更加透明，让劳动者的声音被听见，让善待员工的企业获得更多认可，也让愿意改变的企业拥有改善的机会。</p>
        <p data-manifesto-reveal><strong>我们不只是希望发现问题，更希望推动问题得到解决。</strong> 我们也会从自己做起，将尊重、诚信与责任落实到每一次招聘、每一份协议和每一个决定中。</p>
        <p data-manifesto-reveal>我们知道，一个平台无法改变所有问题，但改变，总需要有人开始。<strong>愿每一份努力都被尊重，每一份善意都能得到回报。</strong></p>
        <p className="join-manifesto-closing" data-manifesto-reveal><strong>让劳动获得尊严，让招聘回归诚信。让善待劳动者，成为真正值得坚持的商业选择。</strong></p>
      </article>
      <footer className="join-manifesto-signoff" data-manifesto-reveal>
        <span className="join-manifesto-rule" aria-hidden="true" />
        <p className="join-manifesto-identity">汇方职场 · HHBA — Human Capability Network</p>
        <p className="join-manifesto-tagline">让机会与人才，找到彼此。</p>
        <p className="join-manifesto-founder-label">创办者 · 闫明骏</p>
        <img className="join-manifesto-signature"
             src={import.meta.env.BASE_URL + 'images/hhba-founder-signature-2026.svg'}
             alt="创办者闫明骏的真实手写签名" width={1301} height={691}
             decoding="async" loading="lazy" />
      </footer>
    </div>
  </section>;
}

export function JoinUsPage({ user }: { user: User | null }) {
  const rolesRef = useRef<HTMLElement | null>(null);
  const formRef = useRef<HTMLElement | null>(null);
  const submissionIdRef = useRef<string | null>(null);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>(blank);
  const [resume, setResume] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const update = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm(old => ({ ...old, [key]: value }));
    submissionIdRef.current = null;
    setError('');
    setPreview(false);
  };
  const jump = (ref: React.RefObject<HTMLElement | null>) =>
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const applyFor = (direction: Direction) => {
    update('direction', direction);
    setStep(0);
    jump(formRef);
  };
  const next = () => {
    if (step === 0) {
      if (!form.name.trim() || !form.contact.trim() || !form.direction) {
        setError('请先填写称呼、邮箱并选择合作方向。'); return;
      }
      if (!EMAIL_RE.test(form.contact.trim())) {
        setError('请填写正确的邮箱地址。'); return;
      }
      if (form.name.trim().length > 80 || form.contact.trim().length > 180) {
        setError('请检查输入长度：称呼最多 80 字，邮箱最多 180 字。'); return;
      }
    }
    if (step === 1 && form.experience.trim().length < 10) {
      setError('请简单介绍相关能力或经历（至少 10 个字）。'); return;
    }
    setError('');
    setStep(s => Math.min(2, s + 1));
    jump(formRef);
  };
  const showPreview = () => {
    if (!form.weeklyTime || !form.mode || !form.acknowledged) {
      setError('请填写合作安排，并确认已知悉当前创业阶段说明。'); return;
    }
    setError('');
    setPreview(true);
    jump(formRef);
  };
  const submitApplication = async () => {
    setError('');
    if (import.meta.env.VITE_HHBA_JOIN_STATIC_PREVIEW === '1') {
      setError('这是 GitHub Pages 静态预览，仅用于检查页面样式和填写流程。请勿在预览环境提交真实个人资料。');
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      const body = new FormData();
      body.append('name', form.name.trim());
      body.append('email', form.contact.trim());
      body.append('direction', form.direction);
      body.append('experience', form.experience.trim());
      body.append('strength', form.strength.trim());
      body.append('portfolio', form.portfolio.trim());
      body.append('weeklyTime', form.weeklyTime);
      body.append('mode', form.mode);
      body.append('note', form.note.trim());
      body.append('acknowledged', form.acknowledged ? 'true' : 'false');
      if (!submissionIdRef.current) submissionIdRef.current = crypto.randomUUID();
      body.append('submissionId', submissionIdRef.current);
      if (resume) body.append('resume', resume);
      const res = await fetch('/api/join-apply', { method: 'POST', body });
      const data = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        const code = data?.error || '';
        const messages: Record<string, string> = {
          INVALID_EMAIL: '请填写正确的邮箱地址。',
          INVALID_INPUT: '请检查填写内容，必填项不能为空或超出长度。',
          INVALID_DIRECTION: '请选择正确的合作方向。',
          INVALID_RESUME: '简历仅支持 PDF 或 Word（.doc/.docx），且不超过 10MB。',
          RATE_LIMITED: '操作太频繁，请稍后再试。',
          EMAIL_NOT_CONFIGURED: '申请通道尚未完成邮箱配置，请稍后再试。',
          EMAIL_SEND_FAILED: '申请已保存，但邮件发送失败，请稍后再试或换个时间提交。',
          EMAIL_DELIVERY_FAILED_UNSAVED: '申请尚未发送成功，请稍后重试，填写内容已保留。',
          STORAGE_UNAVAILABLE: '申请保存服务暂时不可用，请稍后再试，填写内容已保留。',
        };
        setError(messages[code] || '提交失败，请稍后再试。');
        return;
      }
      setSubmitted(true);
    } catch {
      setError('提交失败，请检查网络后重试。');
    } finally {
      setSubmitting(false);
    }
  };
  const selectedRole = roles.find(role => role.id === form.direction);
  return <Shell user={user}>
    <div className="join-page">
      <section className="join-hero" aria-labelledby="join-title">
        <div className="join-hero-main">
          <p className="join-kicker"><span className="join-kicker-dot" aria-hidden="true"/> 汇方职场 · HHBA · 创业合伙人招募</p>
          <h1 id="join-title">一起把 HHBA 做成。<br /><span>也一起分享它的未来。</span></h1>
          <p className="join-hero-desc">HHBA 已经开始做真实的产品，还有很多值得一起攻克的难题。我们想邀请愿意承担责任、创造价值的人同行；对于真正一起建设公司的核心伙伴，我们愿意分享未来公司的实际股权。</p>
          <div className="join-hero-actions">
            <JumpButton onClick={() => jump(rolesRef)}>了解合作机会</JumpButton>
            <Link className="join-btn join-btn-light" to="/vision">了解我们的理念 <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
          {import.meta.env.VITE_HHBA_JOIN_STATIC_PREVIEW === '1' && <div className="join-stage-banner" role="status"><Info size={16} aria-hidden="true" /><span><strong>静态验收预览：</strong>此版本仅供查看招募文案、岗位和表单外观，未连接邮件发送及申请存库，请勿填写真实隐私资料。</span></div>}
        </div>
        <figure className="join-hero-photo">
          <img src={import.meta.env.BASE_URL + 'images/hhba-join-team.webp'}
            alt="四位同事围绕笔记本电脑讨论项目的真实摄影照片"
            width={900} height={600} loading="eager" decoding="async" />
        </figure>
      </section>

      <section className="join-section" id="join-values" aria-labelledby="join-values-title">
        <div className="join-section-head">
          <p className="join-kicker">OUR MISSION</p>
          <h2 id="join-values-title">为什么是 HHBA？</h2>
          <p>人才不应该被简历上的几行文字定义。我们面向求职者，用官方岗位研究、可信证据和 AI 简历优化减少信息差。</p>
        </div>
        <div className="join-values-grid">
          {values.map(v => <article key={v.title} className="join-value-card">
            <span className="join-icon"><v.icon size={21} aria-hidden="true" /></span><h3>{v.title}</h3><p>{v.description}</p>
          </article>)}
        </div>
      </section>

      <section className="join-section join-benefits-section" aria-labelledby="join-benefits-title">
        <div className="join-section-head">
          <p className="join-kicker">PEOPLE FIRST</p>
          <h2 id="join-benefits-title">一起创造价值，也一起分享成果。</h2>
          <p>我们希望让长期参与核心建设的人，有机会真正成为 HHBA 的股东；让承担专项成果的伙伴，也能参与分享自己创造的价值。</p>
        </div>
        <div className="join-benefits-grid">
          {benefits.map(b => <article key={b.title} className="join-benefit-card">
            <span className="join-icon join-benefit-icon"><b.icon size={21} aria-hidden="true" /></span>
            <h3>{b.title}</h3><p>{b.description}</p>
          </article>)}
        </div>
      </section>

      <section className="join-section" ref={rolesRef} id="join-opportunities" aria-labelledby="join-roles-title">
        <div className="join-section-head">
          <p className="join-kicker">WORK WITH US</p>
          <h2 id="join-roles-title">我们想和这些人，一起把事情做成。</h2>
          <p>结合 HHBA V5、国内与国际业务发展及商业化需求，我们更新为 9 个优先合作方向，并保留人才储备与开放自荐。</p>
        </div>
        <div className="join-role-priority-intro" role="note">
          <div><strong>当前优先：技术负责人、AI Agent、后端云计算、招聘数据与用户增长</strong><p>重点解决真实业务稳定性、JD 资产质量和用户增长，国际化、文档及支付专项也欢迎参与。</p></div>
          <span>共同建设 · 共享成长</span>
        </div>
        {roleGroups.map(group => <div className="join-role-group" key={group.id}>
          <div className="join-role-group-heading"><h3>{group.title}</h3><p>{group.description}</p></div>
          <div className="join-role-list">
          {roles.filter(r => (group.ids as readonly string[]).includes(r.id)).map(r => <details className="join-role" key={r.id}>
            <summary>
              <span className="join-role-identity">
                <span className="join-role-tags"><small>{r.team} · 早期合作方向</small><small className={r.priority.startsWith('P0') ? 'join-role-tag-priority' : 'join-role-tag-neutral'}>{r.priority}</small></span>
                <strong>{r.title}</strong><span>{r.desc}</span>
              </span>
              <ChevronDown className="join-role-chevron" size={21} aria-hidden="true"/>
            </summary>
            <div className="join-role-detail">
              <div className="join-role-mission"><span>岗位使命</span><p>{r.mission}</p></div>
              <div className="join-role-detail-grid">
                <section className="join-role-detail-block"><h4>你将负责什么</h4><ul>{r.responsibilities.map(item => <li key={item}>{item}</li>)}</ul></section>
                <section className="join-role-detail-block"><h4>我们希望你具备</h4><ul>{r.required.map(item => <li key={item}>{item}</li>)}</ul></section>
                <section className="join-role-detail-block"><h4>具备这些会更好</h4><ul>{r.preferred.map(item => <li key={item}>{item}</li>)}</ul></section>
                <section className="join-role-detail-block"><h4>合作方式与当前阶段</h4><p>{r.cooperation}</p><p>{r.priorityNote}</p></section>
              </div>
              <div className="join-role-sample"><strong>我们会如何了解你的能力</strong><p>{r.challenge}</p><span>以交流、已有项目和作品为主，不要求无偿完成可直接投入生产的试用项目。</span></div>
              <button type="button" onClick={() => applyFor(r.id)}>填写该方向合作意向 <ArrowRight size={16} aria-hidden="true"/></button>
            </div>
          </details>)}
          </div>
        </div>)}
        <aside className="join-role-advisor-note" aria-label="外部专业顾问招募说明">
          <strong>此外，我们也需要外部专业顾问</strong>
          <p>如果你熟悉劳动关系、股权激励、隐私与网络安全等领域，也欢迎交流。专业服务的具体范围和合作条件由双方另行商议。</p>
        </aside>
      </section>

      <section className="join-section join-progress-section" aria-labelledby="join-progress-title">
        <div className="join-section-head">
          <p className="join-kicker">WHERE WE ARE</p>
          <h2 id="join-progress-title">现在的 HHBA，正在向前走。</h2>
          <p>国内版已上线，V5 工作流、官方 JD、云端可靠性与支付能力仍在迭代，英文国际版处于建设阶段。</p>
        </div>
        <ol className="join-timeline">
          <li><span className="join-step-dot join-step-current"><CheckCircle2 size={17}/></span><div><small>正在推进</small><h3>产品上线与持续迭代</h3><p>HHBA 国内版已上线，AI 研究、官方 JD、简历优化和后台能力持续完善。</p></div></li>
          <li><span className="join-step-dot join-step-current"><UsersRound size={17}/></span><div><small>当前招募</small><h3>寻找一起承担责任的伙伴</h3><p>优先邀请技术、AI Agent、云端后端、数据和增长方向的建设者。</p></div></li>
          <li><span className="join-step-dot"><BriefcaseBusiness size={17}/></span><div><small>未来目标</small><h3>推进公司设立与合伙安排</h3><p>随着团队和合作目标逐渐明确，推进公司设立，并认真确定适合双方的实际股权与合作规则。</p></div></li>
          <li><span className="join-step-dot"><BadgeCheck size={17}/></span><div><small>长期目标</small><h3>一起把产品做出成果</h3><p>用真实用户反馈和产品成长检验合作，让长期贡献成为共享未来成果的基础。</p></div></li>
        </ol>
      </section>

      <BrandManifesto />

      <aside className="join-disclosure join-disclosure-final" aria-labelledby="join-disclosure-title">
        <ShieldPlus size={21} aria-hidden="true" />
        <div><h3 id="join-disclosure-title">关于现在的合作阶段</h3>
          <p>HHBA 仍在创业筹备阶段，公司尚未完成设立，目前也没有稳定的薪资预算。这是一份<strong>创业伙伴合作邀请</strong>：我们真诚希望未来让长期承担核心责任的伙伴实际持有公司股权，也愿意和专项伙伴商议成果收益分享。具体持股比例、取得条件、工作范围、知识产权与退出安排，将在合作前充分协商并依法书面落实；协议生效前并不代表已经取得股份。若实际形成劳动关系，我们仍会依法支付工资并履行法定保障。</p>
        </div>
      </aside>

      <section className="join-section join-apply-section" id="join-apply" ref={formRef} aria-labelledby="join-apply-title">
        <div className="join-section-head">
          <p className="join-kicker">SAY HELLO</p>
          <h2 id="join-apply-title">告诉我们，你想一起做什么。</h2>
          <p>期待认识有想法、愿意一起做事的你。填写合作意向后，我们可以先通过邮件交流，聊聊彼此擅长什么、想一起完成什么。</p>
        </div>
        <div className="join-form-shell">
          <div className="join-form-progress" aria-label="合作意向步骤">
            {['基本信息','专业能力','合作意向'].map((label,i) => <span className={i===step ? 'is-current' : i<step ? 'is-complete' : ''} key={label}><b>{i<step ? <Check size={14} strokeWidth={2.2} aria-hidden="true"/> : String(i+1).padStart(2,'0')}</b>{label}</span>)}
          </div>
          {submitted ? <div className="join-form-body join-form-preview">
            <span className="join-icon"><CheckCircle2 size={23}/></span>
            <h3>已收到你的合作意向</h3>
            <p className="join-preview-warning">申请已发送到 HHBA 邮箱，我们会通过你填写的邮箱与你联系，请留意收件箱。</p>
            <div className="join-form-actions"><button type="button" className="join-btn join-btn-light" onClick={() => {setSubmitted(false);setPreview(false);setStep(0);setForm(blank);setResume(null);submissionIdRef.current=null}}>再填一份 <ArrowLeft size={16}/></button></div>
          </div> : preview ? <div className="join-form-body join-form-preview">
            <span className="join-icon"><CheckCircle2 size={23}/></span>
            <h3>合作意向预览</h3>
            <p className="join-preview-warning">请核对以下信息，确认无误后点提交，申请会发送到 HHBA 邮箱。</p>
            <dl>
              <div><dt>称呼</dt><dd>{form.name.trim()}</dd></div>
              <div><dt>邮箱</dt><dd>{form.contact.trim()}</dd></div>
              <div><dt>合作方向</dt><dd>{selectedRole?.title || '—'}</dd></div>
              <div><dt>每周投入</dt><dd>{form.weeklyTime}</dd></div>
              <div><dt>合作偏好</dt><dd>{form.mode}</dd></div>
              {resume && <div><dt>简历</dt><dd>{resume.name}</dd></div>}
            </dl>
            {error && <p className="join-form-error" role="alert">{error}</p>}
            <div className="join-form-actions"><button type="button" className="join-btn join-btn-light" onClick={() => {setPreview(false);setStep(0)}}>返回修改 <ArrowLeft size={16}/></button><button type="button" className="join-btn join-btn-primary" disabled={submitting} onClick={() => void submitApplication()}>{submitting ? '提交中…' : '提交合作意向'} <ArrowRight size={16}/></button></div>
          </div> : <form className="join-form-body" onSubmit={e => {e.preventDefault(); if(step<2)next();else showPreview()}} noValidate>
            {step === 0 && <>
              <h3>先认识一下你</h3><p className="join-form-description">请填写真实联系邮箱，提交后我们会通过该邮箱与你联系。</p>
              <label htmlFor="join-name">怎么称呼你？ <em>*</em></label>
              <input id="join-name" value={form.name} maxLength={80} autoComplete="off" onChange={e=>update('name',e.target.value)} placeholder="姓名或常用称呼" />
              <label htmlFor="join-contact">邮箱 <em>*</em></label><input id="join-contact" type="email" autoComplete="email" maxLength={180} value={form.contact} onChange={e=>update('contact',e.target.value)} placeholder="你的邮箱地址，例如 name@example.com" />
              <label htmlFor="join-direction">你希望参与哪个方向？ <em>*</em></label>
              <select id="join-direction" value={form.direction} onChange={e=>update('direction',e.target.value as Direction | '')}>
                <option value="">请选择合作方向</option>{roles.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </>}
            {step === 1 && <>
              <h3>你最擅长解决什么问题？</h3><p className="join-form-description">不看头衔堆砌，更想了解你做过什么、擅长什么。</p>
              <label htmlFor="join-experience">相关技能和项目经历 <em>*</em></label>
              <textarea id="join-experience" value={form.experience} onChange={e=>update('experience',e.target.value)} maxLength={1200} rows={5} placeholder="分享一个你真正推动过的项目，至少 10 字" />
              <label htmlFor="join-strength">你希望在 HHBA 解决的问题</label>
              <textarea id="join-strength" value={form.strength} onChange={e=>update('strength',e.target.value)} maxLength={600} rows={3} placeholder="比如：让研究任务故障恢复更可靠，或让 Word 简历排版更完整" />
              <label htmlFor="join-portfolio">作品 / GitHub / 作品集链接（选填）</label>
              <input id="join-portfolio" type="url" value={form.portfolio} onChange={e=>update('portfolio',e.target.value)} maxLength={400} placeholder="https://（不要填写私人文档的访问密钥）" />
              <label htmlFor="join-resume">简历（选填，PDF 或 Word，不超过 10MB）</label>
              <input id="join-resume" type="file" accept=".pdf,.doc,.docx" onChange={e=>{const f=e.target.files?.[0]||null; if(!f){setResume(null);return;} if(!RESUME_EXTS.includes(resumeExt(f.name))){setError('简历仅支持 PDF 或 Word（.doc/.docx）。');setResume(null);return;} if(f.size>RESUME_MAX_BYTES){setError('简历不超过 10MB。');setResume(null);return;} setError('');setResume(f);}} />
              {resume && <p className="join-form-description">已选择：{resume.name}（{Math.ceil(resume.size/1024)} KB）</p>}
            </>}
            {step === 2 && <>
              <h3>聊聊你想如何一起参与</h3><p className="join-form-description">我们更想了解你希望怎么参与、可以投入多少时间。合作目标和权益可以在后续交流中认真商量。</p>
              <div className="join-field-row">
                <div><label htmlFor="join-time">每周预计可以投入多久？ <em>*</em></label><select id="join-time" value={form.weeklyTime} onChange={e=>update('weeklyTime',e.target.value)}><option value="">请选择</option><option>每周 1–5 小时</option><option>每周 6–15 小时</option><option>每周 16–30 小时</option><option>每周 30 小时以上</option><option>待进一步沟通</option></select></div>
                <div><label htmlFor="join-mode">理想合作方式 <em>*</em></label><select id="join-mode" value={form.mode} onChange={e=>update('mode',e.target.value)}><option value="">请选择</option><option>远程协作</option><option>线上线下结合</option><option>灵活协商</option></select></div>
              </div>
              <label htmlFor="join-note">还想告诉我们什么？</label>
              <textarea id="join-note" value={form.note} onChange={e=>update('note',e.target.value)} maxLength={600} rows={3} placeholder="例如协作时间、对项目的想法或想先交流的问题" />
              <label className="join-agreement"><input type="checkbox" checked={form.acknowledged} onChange={e=>update('acknowledged',e.target.checked)}/><span>我已了解 HHBA 当前仍处创业筹备阶段，本次仅表达合作意向，具体股权、收益与合作安排需双方另行协商并依法书面确认。<em> *</em></span></label>
            </>}
            {error && <p className="join-form-error" role="alert">{error}</p>}
            <div className="join-form-actions">
              {step > 0 && <button type="button" className="join-btn join-btn-light" onClick={() => {setStep(s=>s-1);setError('')}}><ArrowLeft size={16} /> 上一步</button>}
              <button type="submit" className="join-btn join-btn-primary">{step === 2 ? '查看填写摘要' : '下一步'} <ArrowRight size={16}/></button>
            </div>
            <p className="join-form-security"><Info size={14}/> 提交后，申请资料会发送到 HHBA 邮箱并保存为申请记录，仅用于合作沟通。</p>
          </form>}
        </div>
      </section>
      <footer className="join-footer"><strong>HHBA. · 汇方职场</strong><span>让机会与人才，找到彼此。也让真正的建设者，共同分享未来。</span></footer>
    </div>
  </Shell>;
}
