import type { User } from '../services/api';
import { Shell } from '../components/Shell';
import { Link } from '../router';
import '../styles/data-use.css';

/** User-facing service rules; do not invent a corporate operator or paid service promises. */
export function TermsPage({ user }: { user: User | null }) {
  return (
    <Shell user={user}>
      <article className="hhba-privacy-article" aria-labelledby="hhba-terms-title">
        <span className="hhba-data-use-kicker">HHBA · USER SERVICE AGREEMENT</span>
        <h1 id="hhba-terms-title">汇方职场用户服务协议</h1>
        <p className="hhba-privacy-meta">适用站点：hhba.work · 当前版本：2026年12月3日</p>
        <p className="hhba-privacy-lead">
          欢迎使用汇方职场（HHBA）。请在注册、登录或使用相关服务前阅读本协议及
          <Link to="/privacy">《隐私政策》</Link>。本协议说明当前平台的账户使用、
          职业信息与智能求职辅助服务规则，不替代依法应当公开的经营主体、联系方式和专项交易条款。
        </p>
        <section>
          <h2>第一条 适用范围</h2>
          <p>平台为个人用户提供职业信息浏览、官方招聘渠道参考、简历管理、AI 岗位研究、匹配分析以及简历优化等功能。各项服务以实际页面明确开放的内容和运行状态为准。尚在测试、筹备或未开放的功能，不视为已提供的服务承诺。</p>
        </section>
        <section>
          <h2>第二条 账户注册与使用</h2>
          <p>注册时，请提供真实、合法且有权使用的账户资料，并妥善保管验证码、密码及登录凭据。不得冒用他人身份、共享用于非法活动的账号，或以自动化方式恶意干扰平台运行。发现账号异常时，应及时更换凭据或通过平台公布的渠道反馈。</p>
          <p>为完成注册、登录及账号安全管理，平台按 <Link to="/privacy">《隐私政策》</Link> 处理必要的认证与账户信息。登录或注册协议勾选不代表你已授权 AI 分析简历；使用该功能前另行确认。</p>
        </section>
        <section>
          <h2>第三条 招聘信息与 AI 辅助服务</h2>
          <p>岗位资料可能包含公开招聘信息、经核验的企业官方内容及明确标注的 AI 参考分析。岗位是否仍在招聘、实际职责、要求、薪酬和申请资格均以招聘企业的官方页面与最终通知为准。平台提供的匹配分数、职业建议及简历优化结果仅供参考，不保证获得面试、录用或特定收入。</p>
          <p>使用 AI 匹配时，平台会按单独的页面授权处理你提交的必要简历信息和任务数据。简历中的经历、成绩、资格及其他陈述应由你自行核实，不应将 AI 生成的未经确认内容作为真实经历投递。平台不会因为你仅使用岗位研究功能就代替你向企业提交简历。</p>
        </section>
        <section>
          <h2>第四条 费用、权益与订单</h2>
          <p>免费功能与收费服务以实际购买页面公布的范围、价格、次数、有效条件及适用规则为准。仅浏览页面、注册或登录不代表自动购买收费服务。付费权益按可信的服务端交易结果核验，不以浏览器跳回支付页面作为付款已完成的证明。具体退款或售后安排应依据订单说明、适用法律和实际履约情况确定。</p>
        </section>
        <section>
          <h2>第五条 个人资料与内容权利</h2>
          <p>你应确保上传简历、作品或其他资料具有合法使用权，不包含与求职目的无关的他人敏感信息。平台仅在提供用户主动选择的服务所必要的范围内处理这些资料；账户文件、临时任务、历史成果的保存与删除方式详见 <Link to="/privacy">《隐私政策》</Link>。</p>
          <p>未经允许，不得批量抓取平台数据、规避安全防护、传播虚假岗位信息、侵犯他人知识产权或利用平台实施欺诈。</p>
        </section>
        <section>
          <h2>第六条 外部招聘网站与服务变更</h2>
          <p>点击企业官方招聘渠道后，将进入相关企业独立运营的网站，其招聘安排、个人信息处理及服务规则由相应网站说明。为保障安全、修复故障或遵守适用规则，平台可能调整功能；涉及重要用户权益或个人信息处理目的变化时，应依法履行必要告知。</p>
        </section>
        <section>
          <h2>第七条 用户权益与争议处理</h2>
          <p>你可以通过个人账户页面查阅、更新或删除可管理的资料，也可以停止当前 AI 任务。对于无法自助处理的事项，应通过平台届时公布并核实的联系渠道提出。平台应当依法保障用户的法定权益，不以本协议排除或者限制依法应承担的责任。</p>
          <p>平台的实际运营主体及正式联系渠道等信息，仍须由运营方依法完整披露；本页面不虚构尚未核实的企业登记信息。</p>
        </section>
        <footer><Link to="/">返回首页</Link>　|　<Link to="/privacy">查看隐私政策</Link>　|　<Link to="/data-use">运营数据使用说明</Link></footer>
      </article>
    </Shell>
  );
}
