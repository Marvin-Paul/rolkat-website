(() => {
  function getPositionTier(member) {
    const role = String(member.role || "").trim();
    if (/\b(chief executive officer|ceo|executive|managing director|director)\b/i.test(role)) return "executive";
    if (/\bmanager\b/i.test(role) && !/\bassistant\b/i.test(role)) return "manager";
    return "support";
  }

  function groupTeamByPosition(team) {
    return ["executive", "manager", "support"]
      .map((tier) => ({
        tier,
        members: team.filter((member) => getPositionTier(member) === tier),
      }))
      .filter((group) => group.members.length > 0);
  }

  function buildHierarchyRows(team) {
    const groups = groupTeamByPosition(team);
    const executiveGroup = groups.find((group) => group.tier === "executive");
    const managerGroup = groups.find((group) => group.tier === "manager");
    const generalManager = managerGroup && managerGroup.members.find((member) => /\bgeneral manager\b/i.test(String(member.role || "")));
    const rows = [];
    const placed = new Set();

    if (executiveGroup) {
      rows.push(executiveGroup);
      executiveGroup.members.forEach((member) => placed.add(member.id));
    }

    if (generalManager) {
      const reportsToExecutive = executiveGroup && executiveGroup.members.some((member) => generalManager.reportsTo === member.id);
      rows.push({ tier: reportsToExecutive ? "reports" : "manager", members: [generalManager] });
      placed.add(generalManager.id);

      const directReports = team.filter((member) =>
        member.reportsTo === generalManager.id &&
        getPositionTier(member) === "manager"
      );
      if (directReports.length) {
        rows.push({ tier: "reports", members: directReports });
        directReports.forEach((member) => placed.add(member.id));
      }
    }

    const otherManagers = (managerGroup ? managerGroup.members : []).filter((member) => !placed.has(member.id));
    if (otherManagers.length) {
      rows.push({ tier: "manager", members: otherManagers });
      otherManagers.forEach((member) => placed.add(member.id));
    }

    const remaining = team
      .filter((member) => !placed.has(member.id))
      .sort((a, b) => (a.rank || Infinity) - (b.rank || Infinity));
    for (let index = 0; index < remaining.length; index += 4) {
      rows.push({ tier: "support", members: remaining.slice(index, index + 4) });
    }

    return rows;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { getPositionTier, groupTeamByPosition, buildHierarchyRows };
  }
  if (typeof window !== "undefined") {
    window.RolkatHierarchy = { getPositionTier, groupTeamByPosition, buildHierarchyRows };
  }
})();
