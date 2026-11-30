import React, { useEffect, useId, useRef } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import DangerButton from '@/components/common/DangerButton'
import { UserList } from '../../../types/collections'

interface DeleteConfirmationModalProps {
    deletingList: UserList | null
    deleteConfirmationInput: string
    setDeleteConfirmationInput: (input: string) => void
    confirmDeleteList: () => void
    cancelDeleteList: () => void
}

function DeleteConfirmationModal({
    deletingList,
    deleteConfirmationInput,
    setDeleteConfirmationInput,
    confirmDeleteList,
    cancelDeleteList,
}: DeleteConfirmationModalProps) {
    const dialogRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const titleId = useId()
    const inputId = useId()
    const isOpen = deletingList !== null
    useFocusTrap(dialogRef, isOpen)
    useEscapeKey(isOpen, cancelDeleteList)
    // Declared after the focus trap so the name field, not the dialog, ends up focused
    useEffect(() => {
        if (isOpen) inputRef.current?.focus()
    }, [isOpen])

    if (!deletingList) return null

    return (
        <div className="fixed inset-0 z-modal-builder flex items-center justify-center">
            <div
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
                onClick={cancelDeleteList}
            />
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                className="relative bg-[#141414] rounded-lg p-6 max-w-sm mx-4 outline-none"
            >
                <h3 id={titleId} className="text-lg font-semibold text-white mb-3">
                    Delete List
                </h3>
                <p className="text-gray-300 mb-4">
                    Are you sure you want to delete &ldquo;{deletingList.name}&rdquo;? This action
                    cannot be undone.
                </p>
                <div className="mb-4">
                    <label htmlFor={inputId} className="block text-sm text-gray-400 mb-2">
                        Type <span className="text-white font-semibold">{deletingList.name}</span>{' '}
                        to confirm:
                    </label>
                    <input
                        id={inputId}
                        ref={inputRef}
                        type="text"
                        value={deleteConfirmationInput}
                        onChange={(e) => setDeleteConfirmationInput(e.target.value)}
                        placeholder={deletingList.name}
                        className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:border-transparent"
                        onKeyDown={(e) => {
                            if (
                                e.key === 'Enter' &&
                                deleteConfirmationInput === deletingList.name
                            ) {
                                confirmDeleteList()
                            }
                        }}
                    />
                </div>
                <div className="flex space-x-3">
                    <DangerButton
                        onClick={confirmDeleteList}
                        disabled={deleteConfirmationInput !== deletingList.name}
                        className="flex-1 px-4 py-2"
                    >
                        Delete list
                    </DangerButton>
                    <button
                        onClick={cancelDeleteList}
                        className="flex-1 px-4 py-2 bg-gray-700 text-white rounded-lg font-medium transition-all duration-200 hover:bg-gray-600"
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    )
}

export default DeleteConfirmationModal
