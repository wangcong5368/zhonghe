import { DM_IDENTITY_TYPE } from '@/views/constant/CommonConstant.js'

export default {
  computed: {
    legalConsumerCertType() {
      if (String(this.form.consumerIdentityType) !== DM_IDENTITY_TYPE.LEGAL) {
        return null
      }
      const option = (this.dict.type.cert_type || []).find(item => item.label === '统一社会信用代码')
      return option ? String(option.value) : null
    },
    originalLegalConsumerName() {
      if (String(this.form.consumerIdentityType) !== DM_IDENTITY_TYPE.LEGAL) {
        return ''
      }
      return this.form.originalConsumerName == null ? '' : String(this.form.originalConsumerName).trim()
    },
    displayOtherPartyInfo() {
      const remark = this.form.remark == null ? '' : String(this.form.remark)
      const name = this.originalLegalConsumerName
      if (!name || remark.split(/[\r\n；;]/).some(item => item.trim() === name)) {
        return remark
      }
      return remark ? `${name}\n${remark}` : name
    }
  },
  watch: {
    form() {
      this.syncLegalConsumerCertType()
    },
    legalConsumerCertType: {
      immediate: true,
      handler() {
        this.syncLegalConsumerCertType()
      }
    }
  },
  methods: {
    syncLegalConsumerCertType() {
      // 字典可能晚于工单加载，编码取自字典，不假定固定值。
      if (this.legalConsumerCertType !== null) {
        this.$set(this.form, 'certType', this.legalConsumerCertType)
      }
    }
  }
}
