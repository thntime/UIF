<template>
  <el-select
    v-model="outbound_obj.outbound_id"
    filterable
    style="width: 100%"
    :placeholder="$translator({ cn: '跟随全局', en: 'Follow Global' })"
    @change="OnChange"
  >
    <el-option
      :label="$translator({ cn: '跟随全局（默认）', en: 'Follow Global' })"
      value=""
    ></el-option>
    <el-option
      :label="$translator({ cn: '直连', en: 'Direct' })"
      value="freedom"
    ></el-option>
    <el-option
      :label="$translator({ cn: '代理（自动组）', en: 'Proxy (Auto)' })"
      value="proxy"
    ></el-option>
    <el-option
      :label="$translator({ cn: '自动优选', en: 'Auto Select' })"
      value="autoSelete"
    ></el-option>
    <el-option
      :label="$translator({ cn: 'Gemini 自动优选', en: 'Gemini Auto Select' })"
      value="geminiAutoSelete"
    ></el-option>
    <el-option-group
      v-for="group in groups"
      :key="group.label"
      :label="group.label"
    >
      <el-option
        v-for="item in group.items"
        :key="item.value"
        :label="item.label"
        :value="item.value"
      ></el-option>
    </el-option-group>
  </el-select>
</template>

<script>
import { mapState } from "vuex";

export default {
  name: "outbound_binding",
  props: ["outbound_obj"],
  computed: {
    ...mapState(["config", "uif"]),
    groups() {
      var res = [];
      var mine = {
        label: this.$translator({ cn: "自添加", en: "Mine" }),
        items: [],
      };
      for (var i in this.config.config.outbounds) {
        var item = this.config.config.outbounds[i];
        if (!item["enabled"] || !item["id"]) {
          continue;
        }
        mine.items.push({ value: item["id"], label: item["tag"] });
      }
      if (mine.items.length > 0) {
        res.push(mine);
      }

      for (var j in this.config.config.subscribe) {
        var sub = this.config.config.subscribe[j];
        var group = {
          label: sub["tag"] || this.$translator({ cn: "订阅", en: "Sub" }),
          items: [],
        };
        for (var k in sub["outbounds"]) {
          var out = sub["outbounds"][k];
          if (!out["enabled"] || !out["id"]) {
            continue;
          }
          group.items.push({ value: out["id"], label: out["tag"] });
        }
        if (group.items.length > 0) {
          res.push(group);
        }
      }
      return res;
    },
  },
  created() {
    // 老的入口配置没有这个字段；被删掉/禁用的绑定回退成跟随全局
    if (this.outbound_obj.outbound_id == undefined) {
      this.outbound_obj.outbound_id = "";
      return;
    }
    var value = this.outbound_obj.outbound_id;
    // 内置选项：跟随全局、直连、代理组、通用自动优选、Gemini 自动优选
    if (
      value == "" ||
      ["freedom", "proxy", "autoSelete", "geminiAutoSelete"].includes(value)
    ) {
      return;
    }
    var known = false;
    for (var i in this.groups) {
      for (var j in this.groups[i].items) {
        if (this.groups[i].items[j].value == value) {
          known = true;
        }
      }
    }
    if (!known) {
      this.outbound_obj.outbound_id = "";
    }
  },
  methods: {
    OnChange() {},
  },
};
</script>

<style scoped></style>
