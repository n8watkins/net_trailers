'use client'

import React from 'react'
import { BellIcon } from '@heroicons/react/24/outline'
import { NotificationPreferences } from '../../types/notifications'

interface NotificationsSectionProps {
    notifications: NotificationPreferences
    notificationsChanged: boolean
    onNotificationsChange: (notifications: Partial<NotificationPreferences>) => void
    onSave: () => void
}

const NotificationsSection: React.FC<NotificationsSectionProps> = ({
    notifications,
    notificationsChanged,
    onNotificationsChange,
    onSave,
}) => {
    return (
        <div className="p-8">
            <div className="mb-6">
                <h2 className="text-2xl font-bold text-white mb-2">Notifications</h2>
                <p className="text-[#b3b3b3]">
                    Manage the notifications you see in the app about new content, updates and
                    activity on your posts
                </p>
            </div>

            <div className="space-y-8">
                {/* General Notifications */}
                <div>
                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center">
                        <BellIcon className="w-5 h-5 mr-2" />
                        General Notifications
                    </h3>
                    <div className="space-y-6 bg-[#0a0a0a] rounded-lg border border-[#313131] p-6">
                        {/* In-App Notifications */}
                        <div className="flex items-start justify-between">
                            <div className="flex-1">
                                <label className="block text-sm font-medium text-[#e5e5e5] mb-1">
                                    In-App Notifications
                                </label>
                                <p className="text-sm text-[#b3b3b3]">
                                    Show notifications within the app
                                </p>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer ml-4">
                                <input
                                    type="checkbox"
                                    checked={notifications.inApp}
                                    onChange={(e) =>
                                        onNotificationsChange({ inApp: e.target.checked })
                                    }
                                    className="sr-only peer"
                                />
                                <div className="w-11 h-6 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
                            </label>
                        </div>
                    </div>
                </div>

                {/* Notification Types */}
                <div>
                    <h3 className="text-lg font-semibold text-white mb-4">Notification Types</h3>
                    <div className="space-y-6 bg-[#0a0a0a] rounded-lg border border-[#313131] p-6">
                        {/* Collection Updates */}
                        <div className="flex items-start justify-between">
                            <div className="flex-1">
                                <label className="block text-sm font-medium text-[#e5e5e5] mb-1">
                                    Collection Updates
                                </label>
                                <p className="text-sm text-[#b3b3b3]">
                                    Get notified when new titles match one of your collections with
                                    an actor or director filter (checked weekly)
                                </p>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer ml-4">
                                <input
                                    type="checkbox"
                                    checked={notifications.types.collection_update}
                                    onChange={(e) =>
                                        onNotificationsChange({
                                            types: {
                                                ...notifications.types,
                                                collection_update: e.target.checked,
                                            },
                                        })
                                    }
                                    className="sr-only peer"
                                />
                                <div className="w-11 h-6 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
                            </label>
                        </div>

                        {/* Trending Updates */}
                        <div className="space-y-4">
                            <div className="flex items-start justify-between">
                                <div className="flex-1">
                                    <label className="block text-sm font-medium text-[#e5e5e5] mb-1">
                                        Trending This Week
                                    </label>
                                    <p className="text-sm text-[#b3b3b3]">
                                        Get notified each Monday about the movies and shows trending
                                        that week
                                    </p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer ml-4">
                                    <input
                                        type="checkbox"
                                        checked={notifications.types.trending_update}
                                        onChange={(e) =>
                                            onNotificationsChange({
                                                types: {
                                                    ...notifications.types,
                                                    trending_update: e.target.checked,
                                                },
                                            })
                                        }
                                        className="sr-only peer"
                                    />
                                    <div className="w-11 h-6 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
                                </label>
                            </div>
                        </div>

                        {/* Likes, comments and replies */}
                        <div className="flex items-start justify-between">
                            <div className="flex-1">
                                <label className="block text-sm font-medium text-[#e5e5e5] mb-1">
                                    Likes, Comments and Replies
                                </label>
                                <p className="text-sm text-[#b3b3b3]">
                                    Get notified in the app when someone likes or comments on your
                                    rankings, or likes or replies to your forum posts
                                </p>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer ml-4">
                                <input
                                    type="checkbox"
                                    checked={notifications.types.social ?? true}
                                    onChange={(e) =>
                                        onNotificationsChange({
                                            types: {
                                                ...notifications.types,
                                                social: e.target.checked,
                                            },
                                        })
                                    }
                                    className="sr-only peer"
                                />
                                <div className="w-11 h-6 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
                            </label>
                        </div>
                    </div>
                </div>

                {/* Save Button */}
                {notificationsChanged && (
                    <div className="flex justify-end pt-6 border-t border-[#313131]">
                        <button
                            onClick={onSave}
                            className="px-6 py-3 bg-brand-500 text-white rounded-lg font-medium transition-all duration-200 hover:bg-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 focus:ring-offset-[#141414]"
                        >
                            Save Changes
                        </button>
                    </div>
                )}
            </div>
        </div>
    )
}

export default NotificationsSection
