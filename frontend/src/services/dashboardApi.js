import api from './api';

export const dashboardApi = {
  getStats: async () => (await api.get('/dashboard/stats')).data,
  getActivity: async () => (await api.get('/dashboard/activity')).data,
  getRecentActivities: async () => {
    const response = await api.get('/dashboard/activity');
    return response.data?.logs || [];
  },
  getUpcomingBirthdays: async () => {
    const response = await api.get('/dashboard/stats');
    return response.data?.upcomingBirthdays || [];
  },
};

export default dashboardApi;
