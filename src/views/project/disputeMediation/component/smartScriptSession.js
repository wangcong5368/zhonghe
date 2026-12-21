import { analyzeTypicalChat } from '@/api/ocr';

function isPhoneAnswered(data) {
  if (!data || data.state !== 'busy' || data.private_data !== 'answered') return false;
  return data.call_direction === 'inbound'
    || (data.call_direction === 'outbound' && data.other_answered === true);
}

// 推荐任务属于当前业务页面的通话会话，不随面板的显示/收起启停。
export default {
  data() {
    return {
      smartScriptVisible: false,
      smartScriptLoading: false,
      smartScriptRegenerating: false,
      smartScriptTimer: null,
      smartScriptSessionStarted: false,
      smartScriptSessionEnded: false,
      smartScriptSessionId: 0,
      smartScriptData: null
    };
  },
  computed: {
    smartScriptPageActive() {
      return Boolean(this.visible || this.dialogVisible || this.minisize);
    },
    smartScriptPhoneState() {
      return this.$store.state.settings.callInfo.data;
    }
  },
  watch: {
    smartScriptPageActive(active) {
      if (!active) {
        this.resetSmartScriptSession();
        return;
      }
      // 页面在通话中途打开时，也接续当前通话的后台推荐。
      this.$nextTick(() => {
        this.syncSmartScriptPhoneState(this.smartScriptPhoneState);
      });
    },
    smartScriptPhoneState: {
      deep: true,
      handler(data) {
        this.syncSmartScriptPhoneState(data);
      }
    },
    callAnsweredFlag(answered) {
      // 话务状态延迟时，以首条 ASR 消息作为接通的补充依据。
      if (answered && !this.smartScriptSessionEnded) this.startSmartScriptSession();
    },
    sseList: {
      deep: true,
      handler() {
        // 首段转写一到即分析，避免必须等用户打开面板或下次轮询。
        if (!this.smartScriptData) this.fetchSmartScriptAnalysis({ silent: true });
      }
    },
    smartScriptSessionEnded(ended) {
      if (ended) this.stopSmartScriptPolling();
    }
  },
  beforeDestroy() {
    this.resetSmartScriptSession();
  },
  methods: {
    syncSmartScriptPhoneState(data) {
      if (!this.smartScriptPageActive) return;
      if (isPhoneAnswered(data)) {
        this.startSmartScriptSession();
      } else if (data && this.smartScriptSessionStarted
        && ['acw', 'ready', 'unready', 'logout'].includes(data.state)) {
        this.endSmartScriptSession();
      }
    },
    startSmartScriptSession() {
      if (!this.smartScriptPageActive || this.smartScriptSessionStarted) return;
      this.smartScriptSessionStarted = true;
      this.smartScriptSessionEnded = false;
      this.startSmartScriptPolling();
      this.$nextTick(() => this.fetchSmartScriptAnalysis({ silent: true }));
    },
    endSmartScriptSession() {
      this.smartScriptSessionEnded = true;
      this.stopSmartScriptPolling();
    },
    resetSmartScriptSession() {
      this.stopSmartScriptPolling();
      // 关闭页面后才返回的旧响应不能恢复已清空的历史，或串入下一次页面。
      this.smartScriptSessionId += 1;
      this.smartScriptSessionStarted = false;
      this.smartScriptSessionEnded = false;
      this.smartScriptVisible = false;
      this.smartScriptData = null;
      this.smartScriptLoading = false;
      this.smartScriptRegenerating = false;
    },
    toggleSmartScript() {
      if (!this.smartScriptSessionStarted && !this.smartScriptData) {
        this.$modal.msgWarning('当前暂无通话');
        return;
      }
      this.smartScriptVisible = !this.smartScriptVisible;
    },
    closeSmartScriptPanel() {
      this.smartScriptVisible = false;
    },
    canAnalyzeSmartScript() {
      return this.smartScriptPageActive && this.smartScriptSessionStarted
        && !this.smartScriptSessionEnded;
    },
    startSmartScriptPolling() {
      if (this.smartScriptTimer != null || !this.canAnalyzeSmartScript()) return;
      this.smartScriptTimer = setInterval(() => {
        this.fetchSmartScriptAnalysis({ silent: true });
      }, 5000);
    },
    stopSmartScriptPolling() {
      if (this.smartScriptTimer != null) {
        clearInterval(this.smartScriptTimer);
        this.smartScriptTimer = null;
      }
    },
    buildSmartScriptMessages() {
      return this.sseList
        .filter(d => d && String(d.message || '').trim())
        .map(d => ({
          role: this.mapRoleToSmartScriptRole(d.role),
          content: String(d.message || '').trim(),
          timestamp: this.formatTranscriptTimestamp(d.timestamp)
        }));
    },
    async fetchSmartScriptAnalysis({ silent = false } = {}) {
      if (!this.canAnalyzeSmartScript()
        || this.smartScriptLoading || this.smartScriptRegenerating) return;
      const messages = this.buildSmartScriptMessages();
      if (!messages.length) return;

      const sessionId = this.smartScriptSessionId;
      this.smartScriptLoading = !silent;
      this.smartScriptRegenerating = silent;
      try {
        const res = await analyzeTypicalChat({ messages });
        if (sessionId !== this.smartScriptSessionId || !this.smartScriptPageActive) return;
        const body = res && res.data ? res.data : res;
        if (body && body.code === 200 && body.data) {
          if (silent && JSON.stringify(this.smartScriptData || {}) === JSON.stringify(body.data)) return;
          this.smartScriptData = body.data;
          return;
        }
        throw new Error((body && (body.message || body.msg)) || '话术推荐生成失败');
      } catch (error) {
        if (!silent && sessionId === this.smartScriptSessionId && this.smartScriptPageActive) {
          this.$modal.msgError(error.message || '话术推荐生成失败');
        }
      } finally {
        if (sessionId === this.smartScriptSessionId) {
          this.smartScriptLoading = false;
          this.smartScriptRegenerating = false;
        }
      }
    },
    async handleSmartScriptRegenerate() {
      await this.fetchSmartScriptAnalysis();
    }
  }
};
