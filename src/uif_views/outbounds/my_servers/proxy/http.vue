<template>
  <el-form label-width="150px">
    <el-row :gutter="5">
      <el-col
        :xs="24"
        :sm="12"
        :md="8"
        :lg="8"
        :xl="8"
        v-if="!uif.pannel.isClient"
      >
        <el-form-item label="设置系统代理">
          <el-switch v-model="outbound_obj.setting.set_system_proxy">
          </el-switch>
        </el-form-item>
      </el-col>

      <el-col
        :xs="24"
        :sm="12"
        :md="8"
        :lg="8"
        :xl="8"
        v-if="!uif.pannel.isClient"
      >
        <el-form-item label="用户名">
          <el-input
            v-model="outbound_obj.setting.users[0].username"
            placeholder="选填"
          ></el-input>
        </el-form-item>
      </el-col>

      <el-col
        :xs="24"
        :sm="12"
        :md="8"
        :lg="8"
        :xl="8"
        v-if="!uif.pannel.isClient"
      >
        <el-form-item label="用户密码">
          <el-input
            v-model="outbound_obj.setting.users[0].password"
            placeholder="选填"
          ></el-input>
        </el-form-item>
      </el-col>

      <el-col :span="24" v-if="!uif.pannel.isClient">
        <el-form-item label=" ">
          <span style="color: #909399; font-size: 12px">
            用户名和密码都填才生效，都空着表示这个入口不需要认证
          </span>
        </el-form-item>
      </el-col>

      <el-col
        :xs="24"
        :sm="12"
        :md="8"
        :lg="8"
        :xl="8"
        v-if="uif.pannel.isClient"
      >
        <el-form-item label="用户名">
          <el-input
            v-model="outbound_obj.setting.username"
            placeholder="选填"
          ></el-input>
        </el-form-item>
      </el-col>

      <el-col
        :xs="24"
        :sm="12"
        :md="8"
        :lg="8"
        :xl="8"
        v-if="uif.pannel.isClient"
      >
        <el-form-item label="用户密码">
          <el-input
            v-model="outbound_obj.setting.password"
            placeholder="选填"
          ></el-input>
        </el-form-item>
      </el-col>
    </el-row>
  </el-form>
</template>

<script>
import { mapState, mapActions } from "vuex";
import { InitSetting } from "@/utils";

export default {
  name: "http",
  props: ["outbound_obj"],
  components: {},
  data() {
    return {
      auth: false,
    };
  },
  computed: {
    ...mapState(["uif"]),
  },
  created() {
    var setting = {
      set_system_proxy: false,
      users: [
        {
          username: "",
          password: "",
        },
      ],
    };
    if (this.uif.pannel.isClient) {
      setting = {
        username: "",
        password: "",
      };
    }
    this.outbound_obj.setting = InitSetting(this.outbound_obj.setting, setting);
  },
  methods: {
    ...mapActions({}),
  },
};
</script>
