sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.AdminDashboard", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        departments: [],
        categories: [],
        filters: {
          DateFrom: "",
          DateTo: "",
          DepartmentID: "ALL",
          Category: "ALL",
          Priority: "ALL",
          Status: "ALL"
        },
        stats: {},
        categoryChartSvg: "",
        deptChartSvg: "",
        monthlyChartSvg: ""
      }), "ad");

      this.getRouter().getRoute("adminDashboard").attachPatternMatched(this._onMatched, this);
    },

    _onMatched: async function () {
      var m = this.getView().getModel("ad");
      try {
        var res = await Promise.all([
          this.models.odataGet("Departments?$orderby=DepartmentName asc"),
          this.models.odataGet("Categories?$orderby=CategoryName asc")
        ]);
        m.setProperty("/departments", [{ ID: "ALL", DepartmentName: "All Departments" }].concat((res[0] && res[0].value) || []));
        m.setProperty("/categories", [{ CategoryName: "ALL" }].concat((res[1] && res[1].value) || []));
      } catch (e) {}
      await this.onApplyFilters();
    },

    onResetFilters: function () {
      this.getView().getModel("ad").setProperty("/filters", {
        DateFrom: "",
        DateTo: "",
        DepartmentID: "ALL",
        Category: "ALL",
        Priority: "ALL",
        Status: "ALL"
      });
      this.onApplyFilters();
    },

    onApplyFilters: async function () {
      var m = this.getView().getModel("ad");
      var f = m.getProperty("/filters");
      m.setProperty("/busy", true);
      try {
        var params = [];
        if (f.DateFrom) params.push("DateFrom='" + encodeURIComponent(f.DateFrom) + "'");
        if (f.DateTo) params.push("DateTo='" + encodeURIComponent(f.DateTo) + "'");
        if (f.DepartmentID && f.DepartmentID !== "ALL") params.push("DepartmentID=" + f.DepartmentID);
        if (f.Category && f.Category !== "ALL") params.push("Category='" + encodeURIComponent(f.Category) + "'");
        if (f.Priority && f.Priority !== "ALL") params.push("Priority='" + encodeURIComponent(f.Priority) + "'");
        if (f.Status && f.Status !== "ALL") params.push("Status='" + encodeURIComponent(f.Status) + "'");

        var stats = await this.models.odataGet("getDashboardStats(" + params.join(",") + ")");
        m.setProperty("/stats", stats || {});
        m.setProperty("/categoryChartSvg", this.models.buildHorizontalBarSvg(stats.ByCategory || [], "#0070f2"));
        m.setProperty("/deptChartSvg", this.models.buildHorizontalBarSvg(stats.ByDepartment || [], "#0d6efd"));
        m.setProperty("/monthlyChartSvg", this.models.buildMonthlyTrendSvg(stats.MonthlyTrends || []));
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onGoAllComplaints: function () {
      this.navTo("allComplaints");
    },

    onGoUserApprovals: function () {
      this.navTo("staffManagement");
    }
  });
});
